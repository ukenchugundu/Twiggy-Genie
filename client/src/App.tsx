import { useEffect, useMemo, useRef, useState, type FormEvent } from 'react';
import {
  Send,
  ShoppingCart,
  Store as StoreIcon,
  Package,
  Users,
  Terminal,
  ShieldCheck,
  Mic,
  MicOff,
  Volume2,
  VolumeX,
  Plus,
  Minus,
  Trash2,
  CloudSun,
  Sparkles,
  Settings,
  LogOut,
  Copy,
  Check,
  AlertTriangle,
  Play,
  Square,
  RefreshCw,
} from 'lucide-react';
import { api, streamGenieChat } from './api';
import { AuthProfileModal } from './components/AuthProfileModal';
import { GroupOrderView } from './components/GroupOrderView';
import { OrderTrackerCard } from './components/OrderTrackerCard';
import { ScenariosPanel, type DemoScenario } from './components/ScenariosPanel';
import { ToolTrace } from './components/ToolTrace';
import type {
  CartSummary,
  ChatMessage,
  DishWithSafety,
  Order,
  PublicUser,
  RestaurantItem,
  ToolTraceItem,
  WeatherForecast,
} from './types';

type RightTab = 'cart' | 'catalog' | 'orders' | 'scenarios' | 'group' | 'mcp';

const STORAGE_TOKEN_KEY = 'twiggy_token';

export default function App() {
  const [token, setToken] = useState<string | null>(() => localStorage.getItem(STORAGE_TOKEN_KEY));
  const [user, setUser] = useState<PublicUser | null>(null);
  const [authModalMode, setAuthModalMode] = useState<'auth' | 'profile' | null>(null);

  const [sessionId, setSessionId] = useState<string | undefined>(undefined);
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [input, setInput] = useState('');
  const [sending, setSending] = useState(false);

  const [rightTab, setRightTab] = useState<RightTab>('cart');
  const [cart, setCart] = useState<CartSummary | null>(null);
  const [orders, setOrders] = useState<Order[]>([]);
  const [restaurants, setRestaurants] = useState<RestaurantItem[]>([]);
  const [selectedRestaurant, setSelectedRestaurant] = useState<RestaurantItem | null>(null);
  const [selectedMenu, setSelectedMenu] = useState<DishWithSafety[]>([]);
  const [catalogQuery, setCatalogQuery] = useState('');
  const [catalogError, setCatalogError] = useState('');

  const [weather, setWeather] = useState('auto');
  const [suggestionsData, setSuggestionsData] = useState<{
    time_of_day: string;
    weather_hint: string;
    suggestions: string[];
    forecast?: WeatherForecast;
    usualRestaurant?: string;
  } | null>(null);
  const [followUpChips, setFollowUpChips] = useState<string[]>([]);

  // Bonus: Voice, Speaker/Mute & Group Orders
  const [listening, setListening] = useState(false);
  const [speakReplies, setSpeakReplies] = useState(false);
  const [isSpeaking, setIsSpeaking] = useState(false);
  const [speakingMsgId, setSpeakingMsgId] = useState<string | null>(null);
  const [voiceBanner, setVoiceBanner] = useState<string>('');
  const speakRepliesRef = useRef(speakReplies);
  const recognitionRef = useRef<{ stop: () => void; abort: () => void } | null>(null);

  useEffect(() => {
    speakRepliesRef.current = speakReplies;
    if (!speakReplies && 'speechSynthesis' in window) {
      window.speechSynthesis.cancel();
      setIsSpeaking(false);
      setSpeakingMsgId(null);
    }
  }, [speakReplies]);

  useEffect(() => {
    return () => {
      recognitionRef.current?.abort();
      if ('speechSynthesis' in window) {
        window.speechSynthesis.cancel();
      }
    };
  }, []);
  const [groupCode, setGroupCode] = useState<string | null>(() => {
    const g = new URLSearchParams(window.location.search).get('group');
    return g ? g.toUpperCase() : null;
  });
  const [friendShareView, setFriendShareView] = useState<boolean>(() =>
    Boolean(new URLSearchParams(window.location.search).get('group')),
  );
  const [copiedMcp, setCopiedMcp] = useState(false);

  const chatEndRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    chatEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages]);

  // Bootstrap authenticated user or open auth modal
  useEffect(() => {
    if (!token) {
      if (!friendShareView) setAuthModalMode('auth');
      return;
    }
    api
      .getProfile(token)
      .then((res) => {
        setUser(res.user);
        setAuthModalMode(null);
      })
      .catch(() => {
        localStorage.removeItem(STORAGE_TOKEN_KEY);
        setToken(null);
        setUser(null);
        if (!friendShareView) setAuthModalMode('auth');
      });
  }, [token, friendShareView]);

  const refreshUserState = async (activeToken: string) => {
    const [cartRes, ordersRes, sugRes] = await Promise.all([
      api.getCart(activeToken),
      api.listOrders(activeToken),
      api.getSuggestions(activeToken, weather),
    ]);
    setCart(cartRes);
    setOrders(ordersRes.orders);
    setSuggestionsData({
      time_of_day: sugRes.context.time_of_day,
      weather_hint: sugRes.context.weather_hint,
      suggestions: sugRes.context.suggestions,
      forecast: sugRes.context.forecast,
      usualRestaurant: sugRes.memory.favorite_restaurants[0]?.restaurant_name,
    });
  };

  useEffect(() => {
    if (!token || !user) return;
    void refreshUserState(token);
    void loadCatalog(token, '');
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [token, user?.id, user?.city, user?.diet, user?.allergens.join(','), weather]);

  // G3: Live order status SSE stream
  useEffect(() => {
    if (!token || !user) return;
    const es = new EventSource(`/api/orders/stream?token=${encodeURIComponent(token)}`);
    es.addEventListener('order_update', (ev) => {
      try {
        const updated = JSON.parse((ev as MessageEvent).data) as Order;
        setOrders((prev) => {
          const idx = prev.findIndex((o) => o.id === updated.id);
          if (idx >= 0) {
            const copy = [...prev];
            copy[idx] = updated;
            return copy;
          }
          return [updated, ...prev];
        });
      } catch {
        // ignore parse issues
      }
    });
    return () => es.close();
  }, [token, user]);

  async function loadCatalog(activeToken: string | null, q: string) {
    setCatalogError('');
    try {
      const res = await api.searchRestaurants(activeToken, {
        query: q || undefined,
        limit: 20,
      });
      setRestaurants(res.restaurants);
      if (res.restaurants[0]) {
        const menu = await api.getMenu(activeToken, res.restaurants[0].id);
        setSelectedRestaurant(res.restaurants[0]);
        setSelectedMenu(menu.dishes);
      }
    } catch (err) {
      setCatalogError(err instanceof Error ? err.message : 'Failed to load restaurants');
    }
  }

  function handleAuthenticated(nextToken: string, nextUser: PublicUser) {
    localStorage.setItem(STORAGE_TOKEN_KEY, nextToken);
    setToken(nextToken);
    setUser(nextUser);
    setAuthModalMode(null);
  }

  function handleLogout() {
    localStorage.removeItem(STORAGE_TOKEN_KEY);
    setToken(null);
    setUser(null);
    setMessages([]);
    setSessionId(undefined);
    setCart(null);
    setOrders([]);
    setAuthModalMode('auth');
  }

  async function sendChatMessage(textToSend?: string) {
    const content = (textToSend ?? input).trim();
    if (!content || !token || sending) return;

    if (!textToSend) setInput('');
    const userMsg: ChatMessage = {
      id: `u_${Date.now()}`,
      role: 'user',
      content,
    };
    const assistantMsgId = `a_${Date.now()}`;
    const assistantMsg: ChatMessage = {
      id: assistantMsgId,
      role: 'assistant',
      content: '',
      tool_calls: [],
    };
    setMessages((prev) => [...prev, userMsg, assistantMsg]);
    setSending(true);

    try {
      await streamGenieChat(
        token,
        { message: content, session_id: sessionId, weather },
        (eventName, data) => {
          if (eventName === 'session' && typeof data.session_id === 'string') {
            setSessionId(data.session_id);
          } else if (eventName === 'text_delta' && typeof data.text === 'string') {
            setMessages((prev) =>
              prev.map((m) =>
                m.id === assistantMsgId ? { ...m, content: m.content + data.text } : m,
              ),
            );
          } else if (eventName === 'tool_start') {
            const item: ToolTraceItem = {
              id: String(data.id),
              name: String(data.name),
              args: (data.args as Record<string, unknown>) ?? {},
              pending: true,
            };
            setMessages((prev) =>
              prev.map((m) =>
                m.id === assistantMsgId
                  ? { ...m, tool_calls: [...(m.tool_calls ?? []), item] }
                  : m,
              ),
            );
          } else if (eventName === 'tool_result') {
            setMessages((prev) =>
              prev.map((m) => {
                if (m.id !== assistantMsgId) return m;
                const updatedCalls = (m.tool_calls ?? []).map((tc) =>
                  tc.id === String(data.id)
                    ? {
                        ...tc,
                        pending: false,
                        result: data.result,
                        is_error: Boolean(data.is_error),
                        duration_ms: Number(data.duration_ms ?? 0),
                      }
                    : tc,
                );
                return { ...m, tool_calls: updatedCalls };
              }),
            );
          } else if (eventName === 'cart_updated') {
            setCart(data.cart as CartSummary);
          } else if (eventName === 'order_placed') {
            const placed = data.order as Order;
            setOrders((prev) => [placed, ...prev.filter((o) => o.id !== placed.id)]);
            setMessages((prev) =>
              prev.map((m) => (m.id === assistantMsgId ? { ...m, order_id: placed.id } : m)),
            );
          } else if (eventName === 'done') {
            const finalReply = String(data.reply ?? '');
            const metrics = data.metrics as ChatMessage['metrics'];
            setMessages((prev) =>
              prev.map((m) =>
                m.id === assistantMsgId
                  ? {
                      ...m,
                      content: finalReply || m.content,
                      metrics,
                    }
                  : m,
              ),
            );
            if (speakRepliesRef.current && finalReply) {
              speakText(finalReply, assistantMsgId);
            }
          } else if (eventName === 'error') {
            setMessages((prev) =>
              prev.map((m) =>
                m.id === assistantMsgId
                  ? { ...m, content: `Error: ${String(data.message ?? 'Unknown error')}` }
                  : m,
              ),
            );
          }
        },
      );
      await refreshUserState(token);
    } catch (err) {
      setMessages((prev) =>
        prev.map((m) =>
          m.id === assistantMsgId
            ? { ...m, content: `Error: ${err instanceof Error ? err.message : 'Request failed'}` }
            : m,
        ),
      );
    } finally {
      setSending(false);
    }
  }

  function stripMarkdownForSpeech(raw: string): string {
    return raw
      .replace(/```[\s\S]*?```/g, '')
      .replace(/`([^`]+)`/g, '$1')
      .replace(/\*\*([^*]+)\*\*/g, '$1')
      .replace(/\*([^*]+)\*/g, '$1')
      .replace(/^#+\s*/gm, '')
      .replace(/^\s*[-•]\s+/gm, '')
      .replace(/\s+/g, ' ')
      .trim();
  }

  function stopSpeech() {
    if ('speechSynthesis' in window) {
      window.speechSynthesis.cancel();
    }
    setIsSpeaking(false);
    setSpeakingMsgId(null);
  }

  function speakText(text: string, msgId?: string) {
    if (!('speechSynthesis' in window)) {
      setVoiceBanner('Text-to-speech is not supported in this browser.');
      return;
    }
    const clean = stripMarkdownForSpeech(text).slice(0, 600);
    if (!clean) return;
    window.speechSynthesis.cancel();
    const utter = new SpeechSynthesisUtterance(clean);
    const voices = window.speechSynthesis.getVoices();
    const preferred =
      voices.find((v) => v.lang.toLowerCase() === 'en-in') ??
      voices.find((v) => v.lang.toLowerCase().startsWith('en'));
    if (preferred) utter.voice = preferred;
    utter.lang = preferred?.lang ?? 'en-IN';
    utter.rate = 1.02;
    utter.onstart = () => {
      setIsSpeaking(true);
      setSpeakingMsgId(msgId ?? null);
    };
    utter.onend = () => {
      setIsSpeaking(false);
      setSpeakingMsgId(null);
    };
    utter.onerror = () => {
      setIsSpeaking(false);
      setSpeakingMsgId(null);
    };
    setIsSpeaking(true);
    setSpeakingMsgId(msgId ?? null);
    window.speechSynthesis.speak(utter);
  }

  function toggleSpeakerMute() {
    setSpeakReplies((prev) => {
      const next = !prev;
      speakRepliesRef.current = next;
      if (!next) {
        stopSpeech();
        setVoiceBanner('Speaker muted — voice replies silenced.');
      } else {
        setVoiceBanner('Speaker unmuted — Genie will read replies aloud.');
      }
      return next;
    });
  }

  function toggleVoiceInput() {
    if (listening) {
      recognitionRef.current?.stop();
      setListening(false);
      setVoiceBanner('Microphone muted.');
      return;
    }

    type SpeechRecInstance = {
      lang: string;
      interimResults: boolean;
      maxAlternatives: number;
      onresult: ((event: { results: ArrayLike<{ isFinal?: boolean } & ArrayLike<{ transcript: string }>> }) => void) | null;
      onerror: ((event: { error?: string }) => void) | null;
      onend: (() => void) | null;
      start: () => void;
      stop: () => void;
      abort: () => void;
    };
    const w = window as unknown as {
      SpeechRecognition?: new () => SpeechRecInstance;
      webkitSpeechRecognition?: new () => SpeechRecInstance;
    };
    const SpeechRec = w.SpeechRecognition || w.webkitSpeechRecognition;
    if (!SpeechRec) {
      setVoiceBanner('Voice mic requires Chrome or Edge (Web Speech API).');
      return;
    }

    stopSpeech();
    const recognition = new SpeechRec();
    recognition.lang = 'en-IN';
    recognition.interimResults = true;
    recognition.maxAlternatives = 1;
    recognitionRef.current = recognition;
    setListening(true);
    setVoiceBanner('Listening... speak in English or Hinglish (click mic again to stop).');

    recognition.onresult = (event) => {
      let combined = '';
      let isFinal = false;
      for (let i = 0; i < event.results.length; i++) {
        combined += event.results[i][0]?.transcript ?? '';
        if (event.results[i].isFinal) isFinal = true;
      }
      if (combined.trim()) {
        setInput(combined.trim());
      }
      if (isFinal) {
        setVoiceBanner('Voice captured — press Send or edit your text.');
      }
    };
    recognition.onerror = (ev) => {
      setListening(false);
      setVoiceBanner(
        ev.error === 'not-allowed'
          ? 'Microphone permission denied in browser.'
          : `Mic stopped (${ev.error ?? 'error'}).`,
      );
    };
    recognition.onend = () => {
      setListening(false);
    };
    recognition.start();
  }

  async function handleRunScenario(scenario: DemoScenario, applyPreset: boolean) {
    if (!token || sending) return;
    if (applyPreset && scenario.profilePreset) {
      const updated = await api.updateProfile(token, scenario.profilePreset);
      setUser(updated.user);
    }
    setSessionId(undefined);
    setMessages([]);
    setFollowUpChips(scenario.followUpHints);
    await sendChatMessage(scenario.prompt);
  }

  async function handleCatalogAddDish(dishId: string) {
    if (!token) return;
    setCatalogError('');
    try {
      const nextCart = await api.modifyCart(token, { dish_id: dishId, quantity: 1, mode: 'add' });
      setCart(nextCart);
      setRightTab('cart');
    } catch (err) {
      setCatalogError(err instanceof Error ? err.message : 'Blocked by guardrails');
    }
  }

  async function handleCreateGroupRoom() {
    if (!token) return;
    const room = await api.createGroupOrder(token, cart?.restaurant_id ?? undefined);
    setGroupCode(room.code);
    setRightTab('group');
  }

  const quickPrompts = useMemo(() => {
    const list = [
      'Order something spicy under ₹300 that arrives in 30 minutes',
      'Kuch teekha aur sasta order karo under ₹250',
      'Make it two',
      'Something nice',
    ];
    if (suggestionsData?.usualRestaurant) {
      list.unshift(`Order my usual from ${suggestionsData.usualRestaurant}`);
    }
    return list;
  }, [suggestionsData?.usualRestaurant]);

  const mcpSnippet = useMemo(
    () =>
      JSON.stringify(
        {
          mcpServers: {
            'twiggy-genie': {
              url: `${window.location.origin}/mcp`,
              headers: {
                Authorization: `Bearer ${token ?? '<YOUR_BEARER_TOKEN>'}`,
              },
            },
          },
        },
        null,
        2,
      ),
    [token],
  );

  if (friendShareView && groupCode) {
    return (
      <div className="min-h-screen bg-stone-950 p-6">
        <div className="mx-auto max-w-2xl">
          <GroupOrderView
            code={groupCode}
            token={token}
            isHostView={false}
            onExitShareMode={() => {
              setFriendShareView(false);
              window.history.replaceState({}, '', '/');
              if (!token) setAuthModalMode('auth');
            }}
          />
        </div>
      </div>
    );
  }

  return (
    <div className="flex h-screen flex-col bg-stone-950 text-stone-100">
      {/* Header */}
      <header className="flex flex-wrap items-center justify-between gap-3 border-b border-stone-800 bg-stone-900/90 px-4 py-2.5">
        <div className="flex items-center gap-3">
          <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-gradient-to-br from-orange-500 to-amber-500 font-black text-stone-950 shadow">
            TG
          </div>
          <div>
            <div className="flex items-center gap-2">
              <h1 className="text-base font-bold tracking-tight">Twiggy Genie</h1>
              <span className="rounded-full bg-emerald-500/15 px-2 py-0.5 text-[10px] font-semibold text-emerald-300 border border-emerald-500/30">
                MCP Connected
              </span>
            </div>
            <p className="text-[11px] text-stone-400">
              AI Food Ordering across 6 cities · Hard Dietary & Allergen Firewall
            </p>
          </div>
        </div>

        {user && (
          <div className="flex flex-wrap items-center gap-2 text-xs">
            <span className="inline-flex items-center gap-1 rounded-full border border-emerald-500/30 bg-emerald-500/10 px-2.5 py-1 text-emerald-300 font-medium">
              <ShieldCheck className="h-3.5 w-3.5" />
              {user.diet.toUpperCase()}
            </span>
            {user.allergens.length > 0 && (
              <span className="rounded-full border border-rose-500/30 bg-rose-500/10 px-2.5 py-1 text-rose-300 font-medium">
                No: {user.allergens.join(', ')}
              </span>
            )}
            <span className="rounded-full border border-stone-700 bg-stone-800 px-2.5 py-1 text-stone-300">
              {user.city} · ₹{user.budget}
            </span>
            <select
              value={weather}
              onChange={(e) => setWeather(e.target.value)}
              title="Weather forecast mode"
              className="rounded-lg border border-stone-700 bg-stone-950 px-2 py-1 text-xs text-stone-300"
            >
              <option value="auto">Live Weather (Auto)</option>
              <option value="rainy">Simulate Rainy</option>
              <option value="hot">Simulate Hot</option>
              <option value="cool">Simulate Cool</option>
            </select>
            <button
              type="button"
              onClick={toggleSpeakerMute}
              title={speakReplies ? 'Mute voice replies' : 'Unmute voice replies'}
              className={`inline-flex items-center gap-1 rounded-lg border px-2.5 py-1 font-medium transition ${
                speakReplies
                  ? 'border-emerald-500/40 bg-emerald-500/15 text-emerald-300'
                  : 'border-stone-700 bg-stone-800 text-stone-400 hover:text-stone-200'
              }`}
            >
              {speakReplies ? <Volume2 className="h-3.5 w-3.5" /> : <VolumeX className="h-3.5 w-3.5" />}
              {isSpeaking ? 'Speaking' : speakReplies ? 'Speaker On' : 'Muted'}
            </button>
            <button
              type="button"
              onClick={() => setAuthModalMode('profile')}
              className="inline-flex items-center gap-1 rounded-lg border border-stone-700 bg-stone-800 px-2.5 py-1 hover:bg-stone-700"
            >
              <Settings className="h-3.5 w-3.5" /> Profile
            </button>
            <button
              type="button"
              onClick={handleLogout}
              className="inline-flex items-center gap-1 rounded-lg border border-stone-700 bg-stone-800 px-2.5 py-1 text-stone-400 hover:text-stone-200"
            >
              <LogOut className="h-3.5 w-3.5" />
            </button>
          </div>
        )}
      </header>

      {/* Main Split Workspace */}
      <div className="flex flex-1 overflow-hidden flex-col lg:flex-row">
        {/* Left: Genie Streaming Chat */}
        <section className="flex flex-1 flex-col border-r border-stone-800 min-h-0">
          {suggestionsData && (
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-stone-800/80 bg-stone-900/40 px-4 py-2 text-xs text-stone-400">
              <div className="flex flex-wrap items-center gap-2">
                <span className="inline-flex items-center gap-1.5 text-stone-200">
                  <CloudSun className="h-3.5 w-3.5 text-amber-400" />
                  {suggestionsData.weather_hint}
                </span>
                {suggestionsData.forecast?.next_3h_forecast &&
                  suggestionsData.forecast.next_3h_forecast.length > 0 && (
                    <span className="hidden md:inline-flex items-center gap-1.5 text-[11px] text-stone-400">
                      {suggestionsData.forecast.next_3h_forecast.map((slot) => (
                        <span
                          key={slot.time}
                          className="rounded bg-stone-800/90 px-1.5 py-0.5 text-[10px]"
                        >
                          {slot.time}: {slot.temp_c}°C ({slot.rain_prob}%)
                        </span>
                      ))}
                    </span>
                  )}
                <button
                  type="button"
                  onClick={() => token && void refreshUserState(token)}
                  title="Refresh live weather forecast"
                  className="text-stone-400 hover:text-amber-300"
                >
                  <RefreshCw className="h-3 w-3" />
                </button>
              </div>
              <div className="flex items-center gap-3">
                <button
                  type="button"
                  onClick={() => setRightTab('scenarios')}
                  className="text-sky-400 hover:text-sky-300 font-medium"
                >
                  Scenarios
                </button>
                <button
                  type="button"
                  onClick={() => {
                    stopSpeech();
                    setFollowUpChips([]);
                    setSessionId(undefined);
                    setMessages([]);
                  }}
                  className="text-orange-400 hover:text-orange-300 font-medium"
                >
                  + New Chat
                </button>
              </div>
            </div>
          )}

          <div className="flex-1 overflow-y-auto p-4 space-y-4">
            {messages.length === 0 && (
              <div className="mx-auto max-w-xl pt-8 text-center space-y-4">
                <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-2xl bg-orange-500/20 text-orange-400">
                  <Sparkles className="h-6 w-6" />
                </div>
                <div>
                  <h2 className="text-lg font-semibold text-stone-100">
                    What are you craving today{user ? `, ${user.name}` : ''}?
                  </h2>
                  <p className="mt-1 text-xs text-stone-400">
                    Genie searches menus, enforces your dietary/allergen guardrails in code, previews
                    orders with confirmation IDs, and streams live status updates.
                  </p>
                </div>
                <div className="flex flex-wrap justify-center gap-2">
                  {quickPrompts.map((qp) => (
                    <button
                      key={qp}
                      type="button"
                      onClick={() => void sendChatMessage(qp)}
                      className="rounded-xl border border-stone-800 bg-stone-900 px-3 py-2 text-xs text-stone-300 hover:border-orange-500/60 hover:text-stone-100 text-left"
                    >
                      “{qp}”
                    </button>
                  ))}
                </div>
              </div>
            )}

            {messages.map((m) => {
              const linkedOrder = m.order_id
                ? orders.find((o) => o.id === m.order_id)
                : undefined;

              return (
                <div
                  key={m.id}
                  className={`flex ${m.role === 'user' ? 'justify-end' : 'justify-start'}`}
                >
                  <div
                    className={`max-w-[85%] rounded-2xl px-4 py-3 text-sm ${
                      m.role === 'user'
                        ? 'bg-orange-500 text-stone-950 font-medium'
                        : 'border border-stone-800 bg-stone-900/80 text-stone-100 w-full max-w-2xl'
                    }`}
                  >
                    {m.role === 'assistant' && m.tool_calls && m.tool_calls.length > 0 && (
                      <ToolTrace calls={m.tool_calls} />
                    )}

                    <div className="whitespace-pre-wrap leading-relaxed">
                      {m.content || (m.role === 'assistant' && sending ? 'Thinking...' : '')}
                    </div>

                    {linkedOrder && (
                      <div className="mt-3">
                        <OrderTrackerCard
                          order={linkedOrder}
                          onCancel={(id) => token && void api.cancelOrder(token, id)}
                        />
                      </div>
                    )}

                    {m.metrics && (
                      <div className="mt-2 flex items-center justify-between gap-3 text-[10px] text-stone-500 border-t border-stone-800/80 pt-1.5">
                        <div className="flex items-center gap-3">
                          <span>{m.metrics.tool_calls_count} tool call(s)</span>
                          <span>{m.metrics.latency_ms}ms</span>
                          <span>{m.metrics.total_tokens} tokens</span>
                          <span>${m.metrics.estimated_cost_usd.toFixed(5)}</span>
                        </div>
                        {m.role === 'assistant' && m.content && (
                          <button
                            type="button"
                            onClick={() =>
                              speakingMsgId === m.id ? stopSpeech() : speakText(m.content, m.id)
                            }
                            title={speakingMsgId === m.id ? 'Stop speaking' : 'Read reply aloud'}
                            className="inline-flex items-center gap-1 rounded px-1.5 py-0.5 text-stone-400 hover:bg-stone-800 hover:text-emerald-300"
                          >
                            {speakingMsgId === m.id ? (
                              <>
                                <Square className="h-3 w-3 text-rose-400" /> Stop
                              </>
                            ) : (
                              <>
                                <Play className="h-3 w-3" /> Speak
                              </>
                            )}
                          </button>
                        )}
                      </div>
                    )}
                  </div>
                </div>
              );
            })}
            <div ref={chatEndRef} />
          </div>

          {/* Voice / Scenario Hints Bar */}
          {(voiceBanner || followUpChips.length > 0) && (
            <div className="border-t border-stone-800/80 bg-stone-950/80 px-3 py-1.5 flex flex-wrap items-center justify-between gap-2 text-xs">
              {voiceBanner ? (
                <span className="text-amber-300 flex items-center gap-2">
                  {voiceBanner}
                  {isSpeaking && (
                    <button
                      type="button"
                      onClick={stopSpeech}
                      className="rounded bg-rose-500/20 px-2 py-0.5 text-[11px] font-medium text-rose-300 hover:bg-rose-500/30"
                    >
                      Stop Speaking
                    </button>
                  )}
                </span>
              ) : (
                <span />
              )}
              {followUpChips.length > 0 && (
                <div className="flex flex-wrap items-center gap-1.5">
                  <span className="text-[11px] text-stone-500">Next step:</span>
                  {followUpChips.map((chip) => (
                    <button
                      key={chip}
                      type="button"
                      disabled={sending}
                      onClick={() => void sendChatMessage(chip)}
                      className="rounded-lg border border-stone-700 bg-stone-900 px-2 py-0.5 text-[11px] text-stone-200 hover:border-orange-500 disabled:opacity-50"
                    >
                      {chip}
                    </button>
                  ))}
                </div>
              )}
            </div>
          )}

          {/* Chat Input Bar */}
          <form
            onSubmit={(e: FormEvent) => {
              e.preventDefault();
              void sendChatMessage();
            }}
            className="border-t border-stone-800 bg-stone-900/80 p-3 flex items-center gap-2"
          >
            <button
              type="button"
              onClick={toggleVoiceInput}
              title={listening ? 'Mute / Stop Microphone' : 'Voice Ordering (English / Hinglish)'}
              aria-label={listening ? 'Stop voice input' : 'Start voice input'}
              className={`rounded-xl border p-2.5 transition ${
                listening
                  ? 'border-rose-500 bg-rose-500/20 text-rose-300 animate-pulse'
                  : 'border-stone-700 bg-stone-950 text-stone-300 hover:border-orange-500'
              }`}
            >
              {listening ? <MicOff className="h-4 w-4" /> : <Mic className="h-4 w-4" />}
            </button>
            <button
              type="button"
              onClick={toggleSpeakerMute}
              title={speakReplies ? 'Mute Speaker' : 'Unmute Speaker (Read Replies Aloud)'}
              aria-label={speakReplies ? 'Mute speaker' : 'Unmute speaker'}
              className={`rounded-xl border p-2.5 transition ${
                speakReplies
                  ? 'border-emerald-500 bg-emerald-500/20 text-emerald-300'
                  : 'border-stone-700 bg-stone-950 text-stone-400 hover:border-stone-600'
              }`}
            >
              {speakReplies ? <Volume2 className="h-4 w-4" /> : <VolumeX className="h-4 w-4" />}
            </button>
            <input
              type="text"
              value={input}
              onChange={(e) => setInput(e.target.value)}
              placeholder='Ask Genie in English or Hinglish... e.g. "spicy veg under ₹300 in 30 mins"'
              className="flex-1 rounded-xl border border-stone-700 bg-stone-950 px-3.5 py-2.5 text-sm text-stone-100 outline-none focus:border-orange-500"
            />
            <button
              type="submit"
              disabled={sending || !input.trim()}
              className="inline-flex items-center gap-1.5 rounded-xl bg-orange-500 px-4 py-2.5 text-sm font-semibold text-stone-950 hover:bg-orange-400 disabled:opacity-50"
            >
              <Send className="h-4 w-4" />
              Send
            </button>
          </form>
        </section>

        {/* Right: Live Cart, Catalog, Orders, Group Orders, MCP Info */}
        <aside className="flex w-full lg:w-[440px] shrink-0 flex-col bg-stone-900/50 min-h-0">
          <div className="grid grid-cols-6 border-b border-stone-800 text-[11px] font-medium">
            <button
              type="button"
              onClick={() => setRightTab('cart')}
              className={`flex items-center justify-center gap-1 py-2.5 border-b-2 ${
                rightTab === 'cart'
                  ? 'border-orange-500 text-orange-400'
                  : 'border-transparent text-stone-400 hover:text-stone-200'
              }`}
            >
              <ShoppingCart className="h-3.5 w-3.5" />
              Cart ({cart?.item_count ?? 0})
            </button>
            <button
              type="button"
              onClick={() => setRightTab('catalog')}
              className={`flex items-center justify-center gap-1 py-2.5 border-b-2 ${
                rightTab === 'catalog'
                  ? 'border-orange-500 text-orange-400'
                  : 'border-transparent text-stone-400 hover:text-stone-200'
              }`}
            >
              <StoreIcon className="h-3.5 w-3.5" />
              Menus
            </button>
            <button
              type="button"
              onClick={() => setRightTab('orders')}
              className={`flex items-center justify-center gap-1 py-2.5 border-b-2 ${
                rightTab === 'orders'
                  ? 'border-orange-500 text-orange-400'
                  : 'border-transparent text-stone-400 hover:text-stone-200'
              }`}
            >
              <Package className="h-3.5 w-3.5" />
              Orders ({orders.length})
            </button>
            <button
              type="button"
              onClick={() => setRightTab('scenarios')}
              className={`flex items-center justify-center gap-1 py-2.5 border-b-2 ${
                rightTab === 'scenarios'
                  ? 'border-orange-500 text-orange-400'
                  : 'border-transparent text-stone-400 hover:text-stone-200'
              }`}
            >
              <Sparkles className="h-3.5 w-3.5" />
              Cases
            </button>
            <button
              type="button"
              onClick={() => setRightTab('group')}
              className={`flex items-center justify-center gap-1 py-2.5 border-b-2 ${
                rightTab === 'group'
                  ? 'border-orange-500 text-orange-400'
                  : 'border-transparent text-stone-400 hover:text-stone-200'
              }`}
            >
              <Users className="h-3.5 w-3.5" />
              Group
            </button>
            <button
              type="button"
              onClick={() => setRightTab('mcp')}
              className={`flex items-center justify-center gap-1 py-2.5 border-b-2 ${
                rightTab === 'mcp'
                  ? 'border-orange-500 text-orange-400'
                  : 'border-transparent text-stone-400 hover:text-stone-200'
              }`}
            >
              <Terminal className="h-3.5 w-3.5" />
              MCP
            </button>
          </div>

          <div className="flex-1 overflow-y-auto p-4">
            {/* LIVE CART PANEL */}
            {rightTab === 'cart' && (
              <div className="space-y-3">
                {!cart || cart.items.length === 0 ? (
                  <div className="rounded-xl border border-dashed border-stone-800 p-6 text-center text-xs text-stone-500">
                    Your live cart is empty. Ask Genie to add dishes or browse Menus.
                  </div>
                ) : (
                  <>
                    <div className="flex items-center justify-between">
                      <div>
                        <h3 className="font-semibold text-stone-100">{cart.restaurant_name}</h3>
                        <p className="text-xs text-stone-400">
                          Est. Delivery: {cart.delivery_eta_minutes} mins
                        </p>
                      </div>
                      <button
                        type="button"
                        onClick={() => token && void api.clearCart(token).then(setCart)}
                        className="text-xs text-rose-400 hover:text-rose-300 flex items-center gap-1"
                      >
                        <Trash2 className="h-3.5 w-3.5" /> Clear
                      </button>
                    </div>

                    <div className="space-y-2">
                      {cart.items.map((item) => (
                        <div
                          key={item.dish_id}
                          className="flex items-center justify-between rounded-xl border border-stone-800 bg-stone-950/70 p-2.5 text-xs"
                        >
                          <div>
                            <div className="font-medium text-stone-100">{item.dish_name}</div>
                            <div className="text-stone-500">
                              ₹{item.unit_price} each · spice {item.spice_level}/5
                            </div>
                          </div>
                          <div className="flex items-center gap-2">
                            <button
                              type="button"
                              onClick={() =>
                                token &&
                                void api
                                  .modifyCart(token, {
                                    dish_id: item.dish_id,
                                    quantity: item.quantity - 1,
                                    mode: 'set',
                                  })
                                  .then(setCart)
                              }
                              className="rounded border border-stone-700 p-1 hover:bg-stone-800"
                            >
                              <Minus className="h-3 w-3" />
                            </button>
                            <span className="w-5 text-center font-semibold">{item.quantity}</span>
                            <button
                              type="button"
                              onClick={() =>
                                token &&
                                void api
                                  .modifyCart(token, {
                                    dish_id: item.dish_id,
                                    quantity: 1,
                                    mode: 'add',
                                  })
                                  .then(setCart)
                              }
                              className="rounded border border-stone-700 p-1 hover:bg-stone-800"
                            >
                              <Plus className="h-3 w-3" />
                            </button>
                            <span className="w-12 text-right font-semibold text-stone-200">
                              ₹{item.line_total}
                            </span>
                          </div>
                        </div>
                      ))}
                    </div>

                    <div className="rounded-xl border border-stone-800 bg-stone-950/90 p-3 text-xs space-y-1.5">
                      <div className="flex justify-between text-stone-400">
                        <span>Subtotal</span>
                        <span>₹{cart.subtotal}</span>
                      </div>
                      <div className="flex justify-between text-stone-400">
                        <span>Delivery fee (free ≥ ₹499)</span>
                        <span>₹{cart.delivery_fee}</span>
                      </div>
                      <div className="flex justify-between border-t border-stone-800 pt-1.5 text-sm font-bold text-stone-100">
                        <span>Total</span>
                        <span>₹{cart.total}</span>
                      </div>

                      {cart.over_user_budget && (
                        <div className="mt-2 flex items-center gap-1.5 rounded-lg bg-amber-500/15 px-2.5 py-1.5 text-amber-300">
                          <AlertTriangle className="h-3.5 w-3.5 shrink-0" />
                          Above your ₹{cart.profile_constraints.budget} budget
                        </div>
                      )}
                      {cart.requires_high_value_confirmation && (
                        <div className="mt-1 flex items-center gap-1.5 rounded-lg bg-rose-500/15 px-2.5 py-1.5 text-rose-300">
                          <AlertTriangle className="h-3.5 w-3.5 shrink-0" />
                          Over ₹2,000 — requires second explicit confirmation
                        </div>
                      )}
                    </div>

                    <button
                      type="button"
                      onClick={() => void sendChatMessage('Preview my cart order')}
                      className="w-full rounded-xl bg-orange-500 py-2 text-xs font-semibold text-stone-950 hover:bg-orange-400"
                    >
                      Ask Genie to Preview & Checkout
                    </button>
                  </>
                )}
              </div>
            )}

            {/* CATALOG BROWSER */}
            {rightTab === 'catalog' && (
              <div className="space-y-3">
                <form
                  onSubmit={(e) => {
                    e.preventDefault();
                    void loadCatalog(token, catalogQuery);
                  }}
                  className="flex gap-2"
                >
                  <input
                    type="text"
                    value={catalogQuery}
                    onChange={(e) => setCatalogQuery(e.target.value)}
                    placeholder="Search restaurants or dishes..."
                    className="flex-1 rounded-lg border border-stone-700 bg-stone-950 px-3 py-1.5 text-xs text-stone-100"
                  />
                  <button
                    type="submit"
                    className="rounded-lg bg-stone-800 px-3 py-1.5 text-xs font-medium hover:bg-stone-700"
                  >
                    Filter
                  </button>
                </form>

                {catalogError && (
                  <div className="rounded-lg border border-rose-500/40 bg-rose-950/40 px-3 py-2 text-xs text-rose-300">
                    {catalogError}
                  </div>
                )}

                <div className="flex gap-1.5 overflow-x-auto pb-1">
                  {restaurants.map((r) => (
                    <button
                      key={r.id}
                      type="button"
                      onClick={async () => {
                        setSelectedRestaurant(r);
                        const menu = await api.getMenu(token, r.id);
                        setSelectedMenu(menu.dishes);
                      }}
                      className={`shrink-0 rounded-lg border px-2.5 py-1.5 text-left text-xs ${
                        selectedRestaurant?.id === r.id
                          ? 'border-orange-500 bg-orange-500/15 text-orange-200'
                          : 'border-stone-800 bg-stone-950 text-stone-300'
                      }`}
                    >
                      <div className="font-semibold flex items-center gap-1">
                        {r.name}
                        {!r.is_open && (
                          <span className="rounded bg-rose-500/20 px-1 text-[9px] text-rose-300">
                            CLOSED
                          </span>
                        )}
                      </div>
                      <div className="text-[10px] text-stone-500">
                        {r.cuisine} · ★{r.rating} · ~{r.min_eta_minutes}m
                      </div>
                    </button>
                  ))}
                </div>

                {selectedRestaurant && (
                  <div className="space-y-2">
                    <div className="rounded-lg bg-stone-950/60 p-2.5 text-xs">
                      <div className="font-semibold text-stone-100">
                        {selectedRestaurant.name} ({selectedRestaurant.id})
                      </div>
                      <div className="text-stone-400 mt-0.5">{selectedRestaurant.description}</div>
                    </div>

                    <div className="space-y-1.5">
                      {selectedMenu.map((d) => (
                        <div
                          key={d.id}
                          className={`flex items-center justify-between rounded-lg border p-2 text-xs ${
                            d.safe_for_user
                              ? 'border-stone-800 bg-stone-950/70'
                              : 'border-rose-900/50 bg-rose-950/20 opacity-75'
                          }`}
                        >
                          <div>
                            <div className="font-medium text-stone-200">
                              {d.name}{' '}
                              <span className="text-[10px] text-stone-500">({d.id})</span>
                            </div>
                            <div className="text-[11px] text-stone-500">
                              ₹{d.price} · {d.veg_type} {d.jain_friendly ? '· Jain' : ''} · spice{' '}
                              {d.spice_level}/5 · ETA {d.delivery_eta_minutes}m
                              {d.allergens.length > 0 ? ` · [${d.allergens.join(', ')}]` : ''}
                            </div>
                            {!d.safe_for_user && (
                              <div className="text-[10px] text-rose-400 mt-0.5">
                                Blocked: {d.blocked_reasons[0]}
                              </div>
                            )}
                          </div>
                          <button
                            type="button"
                            onClick={() => void handleCatalogAddDish(d.id)}
                            className="shrink-0 rounded-md bg-stone-800 px-2.5 py-1 text-[11px] font-medium text-amber-300 hover:bg-stone-700"
                          >
                            + Add
                          </button>
                        </div>
                      ))}
                    </div>
                  </div>
                )}
              </div>
            )}

            {/* ORDERS + LIVE SSE TRACKER */}
            {rightTab === 'orders' && (
              <div className="space-y-3">
                {orders.length === 0 ? (
                  <div className="rounded-xl border border-dashed border-stone-800 p-6 text-center text-xs text-stone-500">
                    No orders placed yet. Live order updates stream automatically over SSE here.
                  </div>
                ) : (
                  orders.map((o) => (
                    <OrderTrackerCard
                      key={o.id}
                      order={o}
                      onCancel={(id) => token && void api.cancelOrder(token, id)}
                    />
                  ))
                )}
              </div>
            )}

            {/* REAL-TIME SCENARIOS */}
            {rightTab === 'scenarios' && (
              <ScenariosPanel
                city={user?.city ?? 'Bengaluru'}
                forecast={suggestionsData?.forecast}
                onRunScenario={(sc, applyPreset) => void handleRunScenario(sc, applyPreset)}
                onCreateGroupOrder={() => void handleCreateGroupRoom()}
              />
            )}

            {/* GROUP ORDER (BONUS) */}
            {rightTab === 'group' && (
              <div className="space-y-3">
                {!groupCode ? (
                  <div className="rounded-xl border border-stone-800 bg-stone-950/70 p-4 text-center space-y-3">
                    <Users className="mx-auto h-7 w-7 text-orange-400" />
                    <div className="text-sm font-semibold">Group Order with Friends</div>
                    <p className="text-xs text-stone-400">
                      Generate a shared link so friends can add their dishes to one combined order,
                      then import it into your guarded cart.
                    </p>
                    <button
                      type="button"
                      onClick={() => void handleCreateGroupRoom()}
                      className="rounded-xl bg-orange-500 px-4 py-2 text-xs font-semibold text-stone-950 hover:bg-orange-400"
                    >
                      Create Group Order Link
                    </button>
                  </div>
                ) : (
                  <GroupOrderView
                    code={groupCode}
                    token={token}
                    isHostView={true}
                    onImportedToCart={() => {
                      if (token) void refreshUserState(token);
                      setRightTab('cart');
                    }}
                  />
                )}
              </div>
            )}

            {/* MCP CLIENT CONFIG */}
            {rightTab === 'mcp' && (
              <div className="space-y-3 text-xs">
                <div className="rounded-xl border border-stone-800 bg-stone-950/70 p-3 space-y-2">
                  <div className="font-semibold text-stone-100">
                    Remote Streamable HTTP MCP Endpoint
                  </div>
                  <p className="text-stone-400">
                    Connect Claude Desktop, Cursor, or MCP Inspector directly to{' '}
                    <code className="text-amber-300">{window.location.origin}/mcp</code> using your
                    personal Bearer token.
                  </p>
                  <div className="flex justify-end">
                    <button
                      type="button"
                      onClick={() => {
                        void navigator.clipboard.writeText(mcpSnippet);
                        setCopiedMcp(true);
                        setTimeout(() => setCopiedMcp(false), 1800);
                      }}
                      className="inline-flex items-center gap-1 rounded-md border border-stone-700 bg-stone-900 px-2.5 py-1 text-stone-200 hover:border-orange-500"
                    >
                      {copiedMcp ? (
                        <Check className="h-3.5 w-3.5 text-emerald-400" />
                      ) : (
                        <Copy className="h-3.5 w-3.5" />
                      )}
                      {copiedMcp ? 'Copied JSON' : 'Copy Config'}
                    </button>
                  </div>
                  <pre className="overflow-x-auto rounded-lg bg-stone-900 p-2.5 font-mono text-[11px] text-emerald-300">
                    {mcpSnippet}
                  </pre>
                </div>
              </div>
            )}
          </div>
        </aside>
      </div>

      {authModalMode && (
        <AuthProfileModal
          mode={authModalMode}
          currentUser={user}
          token={token}
          onClose={user ? () => setAuthModalMode(null) : undefined}
          onAuthenticated={handleAuthenticated}
        />
      )}
    </div>
  );
}
