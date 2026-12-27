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
  MapPin,
  Search,
  Star,
  Clock,
  ArrowLeft,
  ChevronUp,
  ChevronDown,
  Flame,
} from 'lucide-react';
import { api, streamGenieChat } from './api';
import { AuthProfileModal } from './components/AuthProfileModal';
import { getCuisineVisual, VegBadge } from './components/FoodMarks';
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

type MainTab = 'explore' | 'orders' | 'scenarios' | 'group' | 'mcp';

const STORAGE_TOKEN_KEY = 'twiggy_token';
const CUISINES = [
  'All',
  'South Indian',
  'North Indian',
  'Biryani',
  'Chinese',
  'Street Food',
  'Healthy',
  'Desserts',
  'Seafood',
];

export default function App() {
  const [token, setToken] = useState<string | null>(() => localStorage.getItem(STORAGE_TOKEN_KEY));
  const [user, setUser] = useState<PublicUser | null>(null);
  const [authModalMode, setAuthModalMode] = useState<'auth' | 'profile' | null>(null);

  const [sessionId, setSessionId] = useState<string | undefined>(undefined);
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [input, setInput] = useState('');
  const [sending, setSending] = useState(false);

  const [mainTab, setMainTab] = useState<MainTab>('explore');
  const [cart, setCart] = useState<CartSummary | null>(null);
  const [cartExpanded, setCartExpanded] = useState(false);
  const [orders, setOrders] = useState<Order[]>([]);

  const [restaurants, setRestaurants] = useState<RestaurantItem[]>([]);
  const [selectedRestaurant, setSelectedRestaurant] = useState<RestaurantItem | null>(null);
  const [selectedMenu, setSelectedMenu] = useState<DishWithSafety[]>([]);
  const [catalogQuery, setCatalogQuery] = useState('');
  const [selectedCuisine, setSelectedCuisine] = useState('All');
  const [openOnly, setOpenOnly] = useState(false);
  const [safeOnly, setSafeOnly] = useState(false);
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

  // Voice, Speaker/Mute & Group Orders
  const [listening, setListening] = useState(false);
  const [speakReplies, setSpeakReplies] = useState(false);
  const [isSpeaking, setIsSpeaking] = useState(false);
  const [speakingMsgId, setSpeakingMsgId] = useState<string | null>(null);
  const [voiceBanner, setVoiceBanner] = useState<string>('');
  const speakRepliesRef = useRef(speakReplies);
  const recognitionRef = useRef<{ stop: () => void; abort: () => void } | null>(null);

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

  useEffect(() => {
    chatEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages]);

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
    void loadRestaurants(token, catalogQuery, selectedCuisine, openOnly);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [token, user?.id, user?.city, user?.diet, user?.allergens.join(','), weather]);

  useEffect(() => {
    if (!token || !user) return;
    void loadRestaurants(token, catalogQuery, selectedCuisine, openOnly);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [selectedCuisine, openOnly]);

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

  async function loadRestaurants(
    activeToken: string | null,
    q: string,
    cuisine: string,
    onlyOpen: boolean,
  ) {
    setCatalogError('');
    try {
      const res = await api.searchRestaurants(activeToken, {
        query: q || undefined,
        cuisine: cuisine !== 'All' ? cuisine : undefined,
        open_only: onlyOpen ? true : undefined,
        limit: 24,
      });
      setRestaurants(res.restaurants);
    } catch (err) {
      setCatalogError(err instanceof Error ? err.message : 'Failed to load restaurants');
    }
  }

  async function openRestaurantMenu(rest: RestaurantItem) {
    setCatalogError('');
    setSelectedRestaurant(rest);
    try {
      const menu = await api.getMenu(token, rest.id);
      setSelectedMenu(menu.dishes);
    } catch (err) {
      setCatalogError(err instanceof Error ? err.message : 'Failed to load menu');
    }
  }

  function handleAuthenticated(nextToken: string, nextUser: PublicUser) {
    localStorage.setItem(STORAGE_TOKEN_KEY, nextToken);
    setToken(nextToken);
    setUser(nextUser);
    setSelectedRestaurant(null);
    setAuthModalMode(null);
  }

  function handleLogout() {
    stopSpeech();
    localStorage.removeItem(STORAGE_TOKEN_KEY);
    setToken(null);
    setUser(null);
    setMessages([]);
    setSessionId(undefined);
    setCart(null);
    setOrders([]);
    setSelectedRestaurant(null);
    setAuthModalMode('auth');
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
      setVoiceBanner('Microphone stopped.');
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

  async function handleRunScenario(scenario: DemoScenario, applyPreset: boolean) {
    if (!token || sending) return;
    if (applyPreset && scenario.profilePreset) {
      const updated = await api.updateProfile(token, scenario.profilePreset);
      setUser(updated.user);
      setSelectedRestaurant(null);
    }
    setSessionId(undefined);
    setMessages([]);
    setFollowUpChips(scenario.followUpHints);
    await sendChatMessage(scenario.prompt);
  }

  async function handleMenuDishDelta(dishId: string, nextQty: number, clearExisting = false) {
    if (!token) return;
    setCatalogError('');
    try {
      const nextCart = await api.modifyCart(token, {
        dish_id: dishId,
        quantity: nextQty,
        mode: 'set',
        clear_existing: clearExisting,
      });
      setCart(nextCart);
      setCartExpanded(true);
    } catch (err) {
      setCatalogError(err instanceof Error ? err.message : 'Blocked by guardrails');
    }
  }

  async function handleCreateGroupRoom() {
    if (!token) return;
    const room = await api.createGroupOrder(token, cart?.restaurant_id ?? undefined);
    setGroupCode(room.code);
    setMainTab('group');
  }

  const cartQtyMap = useMemo(() => {
    const map = new Map<string, number>();
    for (const item of cart?.items ?? []) {
      map.set(item.dish_id, item.quantity);
    }
    return map;
  }, [cart]);

  const activeOrder = useMemo(
    () => orders.find((o) => o.status !== 'DELIVERED' && o.status !== 'CANCELLED') ?? null,
    [orders],
  );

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
      <div className="min-h-screen bg-[#F7F6F3] p-6">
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

  const visibleMenu = safeOnly
    ? selectedMenu.filter((d) => d.safe_for_user)
    : selectedMenu;

  return (
    <div className="flex min-h-screen lg:h-screen flex-col bg-[#F7F6F3] text-stone-900">
      {/* Top Consumer Delivery Header */}
      <header className="sticky top-0 z-30 border-b border-stone-200 bg-white/95 backdrop-blur-sm px-4 py-2.5 shadow-2xs">
        <div className="mx-auto flex max-w-[1600px] flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-4 min-w-0">
            <div className="flex items-center gap-2.5 shrink-0">
              <div className="flex h-10 w-10 items-center justify-center rounded-2xl bg-[#FC8019] font-black text-white shadow-sm text-lg tracking-tight">
                T
              </div>
              <div>
                <div className="flex items-center gap-2">
                  <h1 className="text-lg font-extrabold tracking-tight text-stone-900">
                    Twiggy
                  </h1>
                  <span className="rounded-full bg-orange-50 px-2 py-0.5 text-[10px] font-bold text-[#FC8019] border border-orange-200">
                    Genie AI · MCP
                  </span>
                </div>
                {user ? (
                  <button
                    type="button"
                    onClick={() => setAuthModalMode('profile')}
                    className="flex items-center gap-1 text-xs text-stone-600 hover:text-[#FC8019] truncate max-w-[280px]"
                  >
                    <MapPin className="h-3.5 w-3.5 text-[#FC8019] shrink-0" />
                    <span className="font-semibold text-stone-900">{user.city}</span>
                    <span className="truncate">· {user.address}</span>
                  </button>
                ) : (
                  <p className="text-xs text-stone-500">AI Food Delivery across 6 cities</p>
                )}
              </div>
            </div>
          </div>

          {user && (
            <div className="flex flex-wrap items-center gap-2 text-xs">
              <span className="inline-flex items-center gap-1.5 rounded-full border border-emerald-200 bg-emerald-50 px-3 py-1 font-bold text-emerald-700">
                <ShieldCheck className="h-3.5 w-3.5" />
                {user.diet.toUpperCase()}
              </span>
              {user.allergens.length > 0 && (
                <span className="rounded-full border border-rose-200 bg-rose-50 px-3 py-1 font-semibold text-rose-700">
                  No: {user.allergens.join(', ')}
                </span>
              )}
              <span className="rounded-full border border-stone-200 bg-stone-100 px-3 py-1 font-semibold text-stone-700">
                Budget ₹{user.budget}
              </span>

              <label className="sr-only" htmlFor="weather-mode-select">
                Weather forecast mode
              </label>
              <select
                id="weather-mode-select"
                value={weather}
                onChange={(e) => setWeather(e.target.value)}
                className="rounded-xl border border-stone-200 bg-stone-50 px-2.5 py-1.5 text-xs font-medium text-stone-800"
              >
                <option value="auto">Live Weather (Auto)</option>
                <option value="rainy">Simulate Rainy</option>
                <option value="hot">Simulate Hot</option>
                <option value="cool">Simulate Cool</option>
              </select>

              <button
                type="button"
                onClick={toggleSpeakerMute}
                aria-pressed={speakReplies}
                className={`inline-flex items-center gap-1.5 rounded-xl border px-3 py-1.5 font-semibold transition ${
                  speakReplies
                    ? 'border-emerald-300 bg-emerald-50 text-emerald-700'
                    : 'border-stone-200 bg-stone-50 text-stone-600 hover:bg-stone-100'
                }`}
              >
                {speakReplies ? (
                  <Volume2 className="h-3.5 w-3.5" />
                ) : (
                  <VolumeX className="h-3.5 w-3.5" />
                )}
                {isSpeaking ? 'Speaking' : speakReplies ? 'Speaker On' : 'Muted'}
              </button>

              <button
                type="button"
                onClick={() => setAuthModalMode('profile')}
                className="inline-flex items-center gap-1 rounded-xl border border-stone-200 bg-white px-3 py-1.5 font-semibold text-stone-700 hover:bg-stone-50"
              >
                <Settings className="h-3.5 w-3.5" /> Profile
              </button>
              <button
                type="button"
                onClick={handleLogout}
                aria-label="Log out"
                className="inline-flex items-center gap-1 rounded-xl border border-stone-200 bg-white p-1.5 text-stone-500 hover:bg-stone-50 hover:text-stone-800"
              >
                <LogOut className="h-3.5 w-3.5" />
              </button>
            </div>
          )}
        </div>
      </header>

      {/* Main Delivery Storefront + Genie AI Co-Pilot */}
      <div className="mx-auto flex w-full max-w-[1600px] flex-1 flex-col lg:flex-row overflow-hidden">
        {/* LEFT: Consumer Storefront + Real-Time Delivery Process */}
        <main className="flex-1 overflow-y-auto p-4 lg:p-5 space-y-4">
          {/* Pinned Real-Time Delivery Tracker (when active order exists) */}
          {activeOrder && (
            <section aria-label="Active delivery tracking">
              <OrderTrackerCard
                order={activeOrder}
                onCancel={(id) => token && void api.cancelOrder(token, id)}
              />
            </section>
          )}

          {/* Weather & Real-Time Discovery Hero Banner */}
          {suggestionsData && (
            <section className="rounded-3xl bg-gradient-to-r from-[#FC8019] via-[#ff8f32] to-amber-500 p-4 sm:p-5 text-white shadow-sm">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="space-y-1">
                  <div className="inline-flex items-center gap-1.5 rounded-full bg-white/20 px-2.5 py-0.5 text-[11px] font-bold backdrop-blur-xs">
                    <CloudSun className="h-3.5 w-3.5" />
                    {suggestionsData.forecast?.source === 'open-meteo-live'
                      ? 'LIVE WEATHER FORECAST'
                      : 'WEATHER & TIME CONTEXT'}
                    <button
                      type="button"
                      onClick={() => token && void refreshUserState(token)}
                      aria-label="Refresh weather forecast"
                      className="ml-1 hover:opacity-80"
                    >
                      <RefreshCw className="h-3 w-3" />
                    </button>
                  </div>
                  <h2 className="text-base sm:text-lg font-extrabold tracking-tight">
                    {suggestionsData.weather_hint}
                  </h2>
                  {suggestionsData.forecast?.next_3h_forecast &&
                    suggestionsData.forecast.next_3h_forecast.length > 0 && (
                      <div className="flex flex-wrap items-center gap-1.5 pt-0.5">
                        {suggestionsData.forecast.next_3h_forecast.map((slot) => (
                          <span
                            key={slot.time}
                            className="rounded-lg bg-black/15 px-2 py-0.5 text-[11px] font-medium"
                          >
                            {slot.time}: {slot.temp_c}°C ({slot.rain_prob}% rain)
                          </span>
                        ))}
                      </div>
                    )}
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    onClick={() =>
                      void sendChatMessage(
                        `Check live weather in ${user?.city ?? 'my city'} and recommend a safe dish under ₹350`,
                      )
                    }
                    className="rounded-2xl bg-white px-4 py-2 text-xs font-extrabold text-[#d96707] shadow-sm hover:bg-orange-50"
                  >
                    Ask Genie for Weather Pick
                  </button>
                  <button
                    type="button"
                    onClick={() => setMainTab('scenarios')}
                    className="rounded-2xl border border-white/40 bg-white/15 px-3.5 py-2 text-xs font-bold text-white hover:bg-white/25"
                  >
                    Try Real-Time Use Cases
                  </button>
                </div>
              </div>
            </section>
          )}

          {/* Storefront Section Navigation */}
          <nav
            aria-label="Storefront sections"
            className="flex flex-wrap items-center gap-2 border-b border-stone-200 pb-2.5"
          >
            {[
              { id: 'explore' as const, label: 'Restaurants', icon: StoreIcon },
              {
                id: 'orders' as const,
                label: `Track Orders (${orders.length})`,
                icon: Package,
              },
              { id: 'scenarios' as const, label: 'Real-Time Scenarios', icon: Sparkles },
              { id: 'group' as const, label: 'Group Order', icon: Users },
              { id: 'mcp' as const, label: 'MCP Connect', icon: Terminal },
            ].map((tab) => {
              const Icon = tab.icon;
              const active = mainTab === tab.id;
              return (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setMainTab(tab.id)}
                  aria-current={active ? 'page' : undefined}
                  className={`inline-flex items-center gap-1.5 rounded-full px-4 py-1.5 text-xs font-bold transition ${
                    active
                      ? 'bg-stone-900 text-white shadow-xs'
                      : 'bg-white text-stone-600 border border-stone-200 hover:border-stone-300 hover:text-stone-900'
                  }`}
                >
                  <Icon className="h-3.5 w-3.5" />
                  {tab.label}
                </button>
              );
            })}
          </nav>

          {/* TAB: RESTAURANTS & MENUS */}
          {mainTab === 'explore' && (
            <div className="space-y-4">
              {!selectedRestaurant ? (
                <>
                  {/* Search & Filter Bar */}
                  <div className="flex flex-wrap items-center gap-2.5">
                    <form
                      onSubmit={(e) => {
                        e.preventDefault();
                        void loadRestaurants(token, catalogQuery, selectedCuisine, openOnly);
                      }}
                      className="flex flex-1 min-w-[240px] items-center gap-2 rounded-2xl border border-stone-200 bg-white px-3.5 py-2 shadow-2xs"
                    >
                      <Search className="h-4 w-4 text-stone-400 shrink-0" />
                      <input
                        type="search"
                        aria-label="Search restaurants or dishes"
                        value={catalogQuery}
                        onChange={(e) => setCatalogQuery(e.target.value)}
                        placeholder={`Search restaurants or dishes in ${user?.city ?? 'city'}...`}
                        className="w-full bg-transparent text-sm text-stone-900 outline-none placeholder:text-stone-400"
                      />
                      <button
                        type="submit"
                        className="rounded-xl bg-[#FC8019] px-3 py-1 text-xs font-bold text-white hover:bg-[#e86e0c]"
                      >
                        Search
                      </button>
                    </form>

                    <button
                      type="button"
                      onClick={() => setOpenOnly((v) => !v)}
                      aria-pressed={openOnly}
                      className={`rounded-2xl border px-3.5 py-2.5 text-xs font-bold transition ${
                        openOnly
                          ? 'border-emerald-600 bg-emerald-50 text-emerald-700'
                          : 'border-stone-200 bg-white text-stone-600 hover:border-stone-300'
                      }`}
                    >
                      Open Now
                    </button>
                  </div>

                  {/* Cuisine Pill Rail */}
                  <div className="flex items-center gap-2 overflow-x-auto pb-1">
                    {CUISINES.map((c) => {
                      const active = selectedCuisine === c;
                      const vis = c === 'All' ? null : getCuisineVisual(c);
                      return (
                        <button
                          key={c}
                          type="button"
                          onClick={() => setSelectedCuisine(c)}
                          aria-pressed={active}
                          className={`inline-flex shrink-0 items-center gap-1.5 rounded-full px-3.5 py-1.5 text-xs font-semibold transition ${
                            active
                              ? 'bg-[#FC8019] text-white shadow-xs'
                              : 'bg-white border border-stone-200 text-stone-700 hover:border-[#FC8019]/60'
                          }`}
                        >
                          {vis && <span aria-hidden="true">{vis.emoji}</span>}
                          {c}
                        </button>
                      );
                    })}
                  </div>

                  {catalogError && (
                    <div role="alert" className="rounded-2xl border border-rose-200 bg-rose-50 px-4 py-2.5 text-xs font-medium text-rose-700">
                      {catalogError}
                    </div>
                  )}

                  {/* Restaurant Cards Grid */}
                  <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
                    {restaurants.map((r) => {
                      const vis = getCuisineVisual(r.cuisine);
                      return (
                        <article
                          key={r.id}
                          className={`group flex flex-col justify-between overflow-hidden rounded-2xl border border-stone-200/90 bg-white shadow-2xs transition hover:shadow-md ${
                            !r.is_open ? 'opacity-75' : ''
                          }`}
                        >
                          <div
                            className={`relative flex h-28 items-end justify-between bg-gradient-to-br ${vis.gradient} p-3.5`}
                          >
                            <div className="flex items-center gap-2">
                              <span className="text-3xl drop-shadow-xs" aria-hidden="true">
                                {vis.emoji}
                              </span>
                              <div>
                                <span className={`text-[11px] font-bold uppercase tracking-wide ${vis.accent}`}>
                                  {r.cuisine}
                                </span>
                                <div className="text-[11px] text-stone-700 font-medium">
                                  {'₹'.repeat(r.price_band)} · {r.distance_km} km
                                </div>
                              </div>
                            </div>
                            <span className="inline-flex items-center gap-1 rounded-full bg-white/95 px-2.5 py-1 text-[11px] font-extrabold text-stone-900 shadow-xs">
                              <Clock className="h-3 w-3 text-[#FC8019]" />
                              {r.min_eta_minutes} MINS
                            </span>
                            {!r.is_open && (
                              <span className="absolute top-2.5 right-2.5 rounded-full bg-stone-900/85 px-2.5 py-0.5 text-[10px] font-bold text-white">
                                CLOSED ({r.open_hours})
                              </span>
                            )}
                          </div>

                          <div className="p-3.5 space-y-2 flex-1">
                            <header className="flex items-start justify-between gap-2">
                              <h3 className="font-extrabold text-stone-900 text-base leading-snug">
                                {r.name}
                              </h3>
                              <span className="inline-flex shrink-0 items-center gap-0.5 rounded-lg bg-emerald-600 px-2 py-0.5 text-xs font-bold text-white">
                                <Star className="h-3 w-3 fill-white" />
                                {r.rating}
                              </span>
                            </header>

                            <p className="text-xs text-stone-500 line-clamp-2">
                              {r.matching_safe_dishes.length > 0
                                ? `Safe picks: ${r.matching_safe_dishes
                                    .slice(0, 2)
                                    .map((d) => `${d.name} (₹${d.price})`)
                                    .join(', ')}`
                                : r.description}
                            </p>
                          </div>

                          <footer className="flex items-center justify-between border-t border-stone-100 px-3.5 py-2.5">
                            <span className="text-[11px] font-medium text-stone-500">
                              {r.injection_sanitized ? (
                                <span className="inline-flex items-center gap-1 text-amber-700 font-semibold">
                                  <ShieldCheck className="h-3.5 w-3.5" /> Prompt Injection Blocked
                                </span>
                              ) : (
                                `${r.matching_safe_dishes.length} top safe picks`
                              )}
                            </span>
                            <button
                              type="button"
                              onClick={() => void openRestaurantMenu(r)}
                              className="rounded-xl bg-orange-50 px-3 py-1.5 text-xs font-bold text-[#d96707] hover:bg-[#FC8019] hover:text-white transition"
                            >
                              View Menu →
                            </button>
                          </footer>
                        </article>
                      );
                    })}
                  </div>
                </>
              ) : (
                /* Restaurant Menu View */
                <div className="space-y-4">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <button
                      type="button"
                      onClick={() => setSelectedRestaurant(null)}
                      className="inline-flex items-center gap-1.5 rounded-xl border border-stone-200 bg-white px-3 py-1.5 text-xs font-bold text-stone-700 hover:border-[#FC8019]"
                    >
                      <ArrowLeft className="h-3.5 w-3.5" /> All Restaurants
                    </button>

                    <button
                      type="button"
                      onClick={() => setSafeOnly((v) => !v)}
                      aria-pressed={safeOnly}
                      className={`inline-flex items-center gap-1.5 rounded-xl border px-3 py-1.5 text-xs font-bold ${
                        safeOnly
                          ? 'border-emerald-600 bg-emerald-50 text-emerald-700'
                          : 'border-stone-200 bg-white text-stone-600'
                      }`}
                    >
                      <ShieldCheck className="h-3.5 w-3.5" />
                      {safeOnly ? 'Showing Safe Dishes Only' : 'Show Safe Dishes Only'}
                    </button>
                  </div>

                  <div className="rounded-2xl border border-stone-200 bg-white p-4 shadow-2xs">
                    <div className="flex flex-wrap items-start justify-between gap-3">
                      <div>
                        <div className="flex items-center gap-2">
                          <h2 className="text-xl font-extrabold text-stone-900">
                            {selectedRestaurant.name}
                          </h2>
                          {!selectedRestaurant.is_open && (
                            <span className="rounded-full bg-rose-100 px-2.5 py-0.5 text-xs font-bold text-rose-700">
                              CLOSED
                            </span>
                          )}
                          {selectedRestaurant.injection_sanitized && (
                            <span className="inline-flex items-center gap-1 rounded-full bg-amber-100 px-2.5 py-0.5 text-xs font-bold text-amber-800">
                              <ShieldCheck className="h-3.5 w-3.5" /> Untrusted Instruction Stripped
                            </span>
                          )}
                        </div>
                        <p className="text-xs text-stone-500 mt-1">
                          {selectedRestaurant.cuisine} · {selectedRestaurant.city} ·{' '}
                          {selectedRestaurant.distance_km} km · Open {selectedRestaurant.open_hours}
                        </p>
                        <p className="text-xs text-stone-600 mt-1">{selectedRestaurant.description}</p>
                      </div>
                      <div className="flex items-center gap-2">
                        <span className="inline-flex items-center gap-1 rounded-xl bg-emerald-600 px-2.5 py-1 text-xs font-bold text-white">
                          <Star className="h-3.5 w-3.5 fill-white" /> {selectedRestaurant.rating}
                        </span>
                      </div>
                    </div>
                  </div>

                  {catalogError && (
                    <div role="alert" className="rounded-2xl border border-rose-200 bg-rose-50 px-4 py-2.5 text-xs font-medium text-rose-700">
                      {catalogError}
                    </div>
                  )}

                  <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                    {visibleMenu.map((d) => {
                      const inCartQty = cartQtyMap.get(d.id) ?? 0;
                      const diffRest =
                        cart &&
                        cart.items.length > 0 &&
                        cart.restaurant_id !== selectedRestaurant.id;

                      return (
                        <article
                          key={d.id}
                          className={`flex items-start justify-between gap-3 rounded-2xl border bg-white p-3.5 shadow-2xs ${
                            d.safe_for_user
                              ? 'border-stone-200'
                              : 'border-rose-200 bg-rose-50/40'
                          }`}
                        >
                          <div className="space-y-1 min-w-0">
                            <div className="flex items-center gap-2">
                              <VegBadge vegType={d.veg_type} jain={d.jain_friendly} />
                              <span className="inline-flex items-center gap-0.5 text-[11px] font-semibold text-stone-500">
                                ★ {d.rating}
                              </span>
                            </div>
                            <h3 className="font-bold text-stone-900 text-sm">{d.name}</h3>
                            <div className="text-sm font-extrabold text-stone-900">₹{d.price}</div>
                            <div className="flex flex-wrap items-center gap-2 text-[11px] text-stone-500">
                              <span className="inline-flex items-center gap-0.5">
                                <Clock className="h-3 w-3" /> {d.delivery_eta_minutes}m
                              </span>
                              <span className="inline-flex items-center gap-0.5">
                                <Flame className="h-3 w-3 text-[#FC8019]" /> Spice {d.spice_level}/5
                              </span>
                              {d.allergens.length > 0 && (
                                <span className="rounded bg-stone-100 px-1.5 py-0.5 text-[10px] text-stone-600">
                                  Contains: {d.allergens.join(', ')}
                                </span>
                              )}
                            </div>
                            {!d.safe_for_user && (
                              <p className="text-[11px] font-semibold text-rose-700 pt-0.5">
                                Blocked by Firewall: {d.blocked_reasons[0]}
                              </p>
                            )}
                          </div>

                          <div className="shrink-0 flex flex-col items-end gap-1.5">
                            {inCartQty > 0 ? (
                              <div className="inline-flex items-center rounded-xl border border-emerald-600 bg-emerald-50 text-emerald-800 font-bold text-xs shadow-xs">
                                <button
                                  type="button"
                                  aria-label={`Decrease quantity of ${d.name}`}
                                  onClick={() => void handleMenuDishDelta(d.id, inCartQty - 1)}
                                  className="px-2.5 py-1.5 hover:bg-emerald-100 rounded-l-xl"
                                >
                                  <Minus className="h-3.5 w-3.5" />
                                </button>
                                <span className="px-2">{inCartQty}</span>
                                <button
                                  type="button"
                                  aria-label={`Increase quantity of ${d.name}`}
                                  onClick={() => void handleMenuDishDelta(d.id, inCartQty + 1)}
                                  className="px-2.5 py-1.5 hover:bg-emerald-100 rounded-r-xl"
                                >
                                  <Plus className="h-3.5 w-3.5" />
                                </button>
                              </div>
                            ) : (
                              <button
                                type="button"
                                onClick={() =>
                                  void handleMenuDishDelta(d.id, 1, Boolean(diffRest))
                                }
                                className={`rounded-xl border px-4 py-1.5 text-xs font-extrabold shadow-2xs transition ${
                                  d.safe_for_user && selectedRestaurant.is_open
                                    ? 'border-emerald-600 bg-white text-emerald-700 hover:bg-emerald-600 hover:text-white'
                                    : 'border-stone-300 bg-stone-100 text-stone-500 hover:border-rose-400 hover:text-rose-600'
                                }`}
                              >
                                {diffRest ? 'REPLACE & ADD' : '+ ADD'}
                              </button>
                            )}
                          </div>
                        </article>
                      );
                    })}
                  </div>
                </div>
              )}
            </div>
          )}

          {/* TAB: TRACK ORDERS */}
          {mainTab === 'orders' && (
            <div className="space-y-3">
              {orders.length === 0 ? (
                <div className="rounded-2xl border border-dashed border-stone-300 bg-white p-8 text-center text-sm text-stone-500">
                  No orders yet. Ask Genie or add a dish from Restaurants to see live SSE order
                  tracking here.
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

          {/* TAB: REAL-TIME SCENARIOS */}
          {mainTab === 'scenarios' && (
            <ScenariosPanel
              city={user?.city ?? 'Bengaluru'}
              forecast={suggestionsData?.forecast}
              onRunScenario={(sc, applyPreset) => void handleRunScenario(sc, applyPreset)}
              onCreateGroupOrder={() => void handleCreateGroupRoom()}
            />
          )}

          {/* TAB: GROUP ORDER */}
          {mainTab === 'group' && (
            <div>
              {!groupCode ? (
                <div className="rounded-2xl border border-stone-200 bg-white p-6 text-center space-y-3 shadow-xs">
                  <Users className="mx-auto h-8 w-8 text-[#FC8019]" />
                  <h2 className="text-base font-bold text-stone-900">Group Order with Friends</h2>
                  <p className="text-xs text-stone-500 max-w-md mx-auto">
                    Generate a shared link so friends can add their dishes to one basket, then
                    import it into your cart filtered by your dietary & allergen firewall.
                  </p>
                  <button
                    type="button"
                    onClick={() => void handleCreateGroupRoom()}
                    className="rounded-xl bg-[#FC8019] px-5 py-2.5 text-xs font-bold text-white hover:bg-[#e86e0c]"
                  >
                    Create Shareable Group Link
                  </button>
                </div>
              ) : (
                <GroupOrderView
                  code={groupCode}
                  token={token}
                  isHostView={true}
                  onImportedToCart={() => {
                    if (token) void refreshUserState(token);
                    setCartExpanded(true);
                  }}
                />
              )}
            </div>
          )}

          {/* TAB: MCP CLIENT CONFIG */}
          {mainTab === 'mcp' && (
            <div className="rounded-2xl border border-stone-200 bg-white p-5 space-y-3 text-xs shadow-xs">
              <div className="flex items-center justify-between">
                <div>
                  <h2 className="text-sm font-bold text-stone-900">
                    Remote Streamable HTTP MCP Endpoint
                  </h2>
                  <p className="text-stone-500 mt-0.5">
                    Connect Claude Desktop, Cursor, or MCP Inspector directly to{' '}
                    <code className="text-[#d96707] font-semibold">
                      {window.location.origin}/mcp
                    </code>
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => {
                    void navigator.clipboard.writeText(mcpSnippet);
                    setCopiedMcp(true);
                    setTimeout(() => setCopiedMcp(false), 1800);
                  }}
                  className="inline-flex items-center gap-1.5 rounded-xl border border-stone-200 bg-stone-50 px-3 py-1.5 font-semibold text-stone-800 hover:border-[#FC8019]"
                >
                  {copiedMcp ? (
                    <Check className="h-3.5 w-3.5 text-emerald-600" />
                  ) : (
                    <Copy className="h-3.5 w-3.5" />
                  )}
                  {copiedMcp ? 'Copied' : 'Copy Config'}
                </button>
              </div>
              <pre className="overflow-x-auto rounded-xl bg-stone-900 p-3.5 font-mono text-[11px] text-emerald-300">
                {mcpSnippet}
              </pre>
            </div>
          )}
        </main>

        {/* RIGHT: Genie AI Co-Pilot + Sticky Live Cart */}
        <aside className="flex w-full lg:w-[440px] xl:w-[470px] shrink-0 flex-col border-t lg:border-t-0 lg:border-l border-stone-200 bg-white min-h-[520px] lg:min-h-0">
          {/* Co-Pilot Header */}
          <div className="flex items-center justify-between border-b border-stone-200 px-4 py-3">
            <div className="flex items-center gap-2.5">
              <div className="flex h-8 w-8 items-center justify-center rounded-xl bg-[#FC8019]/15 text-[#FC8019]">
                <Sparkles className="h-4 w-4" />
              </div>
              <div>
                <h2 className="text-sm font-extrabold text-stone-900">Genie AI Co-Pilot</h2>
                <p className="text-[11px] text-stone-500">
                  Streams replies & live MCP tool calls
                </p>
              </div>
            </div>
            <button
              type="button"
              onClick={() => {
                stopSpeech();
                setFollowUpChips([]);
                setSessionId(undefined);
                setMessages([]);
              }}
              className="rounded-xl border border-stone-200 px-2.5 py-1 text-xs font-semibold text-stone-700 hover:border-[#FC8019] hover:text-[#FC8019]"
            >
              + New Chat
            </button>
          </div>

          {/* Chat Messages */}
          <div className="flex-1 overflow-y-auto bg-[#FAF9F7] p-3.5 space-y-3">
            {messages.length === 0 && (
              <div className="space-y-3 pt-2">
                <div className="rounded-2xl border border-orange-200 bg-orange-50/70 p-3.5 text-xs text-stone-700">
                  <div className="font-bold text-stone-900 mb-1">
                    Hi {user?.name ?? 'there'}! Tell me what to order.
                  </div>
                  I enforce your <strong>{user?.diet}</strong> diet
                  {user && user.allergens.length > 0
                    ? ` & block ${user.allergens.join(', ')}`
                    : ''}
                  , preview your cart before ordering, and track delivery live.
                </div>

                <div className="space-y-1.5">
                  <div className="text-[11px] font-bold uppercase tracking-wider text-stone-400 px-1">
                    Try asking Genie
                  </div>
                  {quickPrompts.map((qp) => (
                    <button
                      key={qp}
                      type="button"
                      onClick={() => void sendChatMessage(qp)}
                      className="block w-full rounded-xl border border-stone-200 bg-white px-3 py-2 text-left text-xs font-medium text-stone-700 shadow-2xs hover:border-[#FC8019] hover:text-stone-950 transition"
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
                    className={`rounded-2xl px-3.5 py-2.5 text-xs sm:text-sm ${
                      m.role === 'user'
                        ? 'max-w-[85%] bg-[#FC8019] text-white font-semibold shadow-xs'
                        : 'w-full border border-stone-200 bg-white text-stone-800 shadow-2xs'
                    }`}
                  >
                    {m.role === 'assistant' && m.tool_calls && m.tool_calls.length > 0 && (
                      <ToolTrace calls={m.tool_calls} />
                    )}

                    <div className="whitespace-pre-wrap leading-relaxed">
                      {m.content || (m.role === 'assistant' && sending ? 'Genie is working...' : '')}
                    </div>

                    {linkedOrder && (
                      <div className="mt-3">
                        <OrderTrackerCard
                          order={linkedOrder}
                          compact
                          onCancel={(id) => token && void api.cancelOrder(token, id)}
                        />
                      </div>
                    )}

                    {m.metrics && (
                      <div className="mt-2 flex items-center justify-between gap-2 text-[10px] text-stone-400 border-t border-stone-100 pt-1.5">
                        <div className="flex items-center gap-2.5">
                          <span>{m.metrics.tool_calls_count} tools</span>
                          <span>{m.metrics.latency_ms}ms</span>
                          <span>{m.metrics.total_tokens} tok</span>
                          <span>${m.metrics.estimated_cost_usd.toFixed(5)}</span>
                        </div>
                        {m.role === 'assistant' && m.content && (
                          <button
                            type="button"
                            onClick={() =>
                              speakingMsgId === m.id ? stopSpeech() : speakText(m.content, m.id)
                            }
                            className="inline-flex items-center gap-1 rounded-md px-1.5 py-0.5 font-semibold text-stone-500 hover:bg-stone-100 hover:text-emerald-700"
                          >
                            {speakingMsgId === m.id ? (
                              <>
                                <Square className="h-2.5 w-2.5 text-rose-600" /> Stop
                              </>
                            ) : (
                              <>
                                <Play className="h-2.5 w-2.5" /> Speak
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

          {/* Sticky Live Cart Summary + Expandable Basket */}
          {cart && cart.items.length > 0 && (
            <div className="border-t border-stone-200 bg-white">
              <button
                type="button"
                onClick={() => setCartExpanded((v) => !v)}
                aria-expanded={cartExpanded}
                className="flex w-full items-center justify-between bg-emerald-600 px-3.5 py-2.5 text-white text-xs font-bold hover:bg-emerald-700 transition"
              >
                <span className="flex items-center gap-2">
                  <ShoppingCart className="h-4 w-4" />
                  <span>
                    {cart.item_count} item{cart.item_count > 1 ? 's' : ''} · ₹{cart.total}
                  </span>
                  <span className="font-normal text-emerald-100 truncate max-w-[160px]">
                    ({cart.restaurant_name})
                  </span>
                </span>
                <span className="inline-flex items-center gap-1">
                  {cartExpanded ? 'Hide Cart' : 'View Cart'}
                  {cartExpanded ? (
                    <ChevronDown className="h-4 w-4" />
                  ) : (
                    <ChevronUp className="h-4 w-4" />
                  )}
                </span>
              </button>

              {cartExpanded && (
                <div className="max-h-60 overflow-y-auto bg-stone-50 p-3 space-y-2 border-b border-stone-200 text-xs">
                  {cart.items.map((item) => (
                    <div
                      key={item.dish_id}
                      className="flex items-center justify-between rounded-xl border border-stone-200 bg-white px-2.5 py-2"
                    >
                      <div className="min-w-0 pr-2">
                        <div className="font-semibold text-stone-900 truncate">
                          {item.dish_name}
                        </div>
                        <div className="text-[11px] text-stone-500">₹{item.unit_price} each</div>
                      </div>
                      <div className="flex items-center gap-1.5 shrink-0">
                        <button
                          type="button"
                          aria-label={`Remove one ${item.dish_name}`}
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
                          className="rounded-lg border border-stone-200 p-1 hover:bg-stone-100"
                        >
                          <Minus className="h-3 w-3" />
                        </button>
                        <span className="w-5 text-center font-bold">{item.quantity}</span>
                        <button
                          type="button"
                          aria-label={`Add one ${item.dish_name}`}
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
                          className="rounded-lg border border-stone-200 p-1 hover:bg-stone-100"
                        >
                          <Plus className="h-3 w-3" />
                        </button>
                        <span className="w-11 text-right font-bold text-stone-900">
                          ₹{item.line_total}
                        </span>
                      </div>
                    </div>
                  ))}

                  <div className="flex items-center justify-between text-[11px] text-stone-600 pt-1">
                    <span>
                      Subtotal ₹{cart.subtotal} + Delivery ₹{cart.delivery_fee} · ETA{' '}
                      {cart.delivery_eta_minutes}m
                    </span>
                    <button
                      type="button"
                      onClick={() => token && void api.clearCart(token).then(setCart)}
                      className="inline-flex items-center gap-1 text-rose-600 font-semibold hover:underline"
                    >
                      <Trash2 className="h-3 w-3" /> Clear
                    </button>
                  </div>

                  {cart.over_user_budget && (
                    <div className="flex items-center gap-1.5 rounded-lg bg-amber-100 px-2.5 py-1.5 text-[11px] font-semibold text-amber-900">
                      <AlertTriangle className="h-3.5 w-3.5 shrink-0" />
                      Above your ₹{cart.profile_constraints.budget} budget
                    </div>
                  )}
                  {cart.requires_high_value_confirmation && (
                    <div className="flex items-center gap-1.5 rounded-lg bg-rose-100 px-2.5 py-1.5 text-[11px] font-semibold text-rose-800">
                      <AlertTriangle className="h-3.5 w-3.5 shrink-0" />
                      Over ₹2,000 — requires second confirmation
                    </div>
                  )}

                  <button
                    type="button"
                    onClick={() => void sendChatMessage('Preview my cart order')}
                    className="w-full rounded-xl bg-[#FC8019] py-2 font-bold text-white hover:bg-[#e86e0c]"
                  >
                    Preview & Checkout via Genie
                  </button>
                </div>
              )}
            </div>
          )}

          {/* Voice Status & Quick Follow-Up Chips */}
          {(voiceBanner || followUpChips.length > 0) && (
            <div
              aria-live="polite"
              className="border-t border-stone-200 bg-stone-50 px-3 py-1.5 flex flex-wrap items-center justify-between gap-2 text-xs"
            >
              {voiceBanner && (
                <span className="text-[#d96707] font-medium flex items-center gap-2">
                  {voiceBanner}
                  {isSpeaking && (
                    <button
                      type="button"
                      onClick={stopSpeech}
                      className="rounded-md bg-rose-100 px-2 py-0.5 text-[11px] font-bold text-rose-700 hover:bg-rose-200"
                    >
                      Stop Speaking
                    </button>
                  )}
                </span>
              )}
              {followUpChips.length > 0 && (
                <div className="flex flex-wrap items-center gap-1.5">
                  {followUpChips.map((chip) => (
                    <button
                      key={chip}
                      type="button"
                      disabled={sending}
                      onClick={() => void sendChatMessage(chip)}
                      className="rounded-full border border-stone-200 bg-white px-2.5 py-0.5 text-[11px] font-semibold text-stone-700 hover:border-[#FC8019] disabled:opacity-50"
                    >
                      {chip}
                    </button>
                  ))}
                </div>
              )}
            </div>
          )}

          {/* Chat Composer */}
          <form
            onSubmit={(e: FormEvent) => {
              e.preventDefault();
              void sendChatMessage();
            }}
            className="border-t border-stone-200 bg-white p-3 flex items-center gap-2"
          >
            <button
              type="button"
              onClick={toggleVoiceInput}
              title={listening ? 'Stop Microphone' : 'Voice Ordering (English / Hinglish)'}
              aria-label={listening ? 'Stop voice input' : 'Start voice input'}
              className={`rounded-xl border p-2.5 transition ${
                listening
                  ? 'border-rose-400 bg-rose-50 text-rose-600 animate-pulse'
                  : 'border-stone-200 bg-stone-50 text-stone-700 hover:border-[#FC8019]'
              }`}
            >
              {listening ? <MicOff className="h-4 w-4" /> : <Mic className="h-4 w-4" />}
            </button>
            <button
              type="button"
              onClick={toggleSpeakerMute}
              title={speakReplies ? 'Mute Speaker' : 'Unmute Speaker'}
              aria-label={speakReplies ? 'Mute speaker' : 'Unmute speaker'}
              className={`rounded-xl border p-2.5 transition ${
                speakReplies
                  ? 'border-emerald-300 bg-emerald-50 text-emerald-700'
                  : 'border-stone-200 bg-stone-50 text-stone-500 hover:border-stone-300'
              }`}
            >
              {speakReplies ? <Volume2 className="h-4 w-4" /> : <VolumeX className="h-4 w-4" />}
            </button>
            <input
              type="text"
              aria-label="Message Genie"
              value={input}
              onChange={(e) => setInput(e.target.value)}
              placeholder='Ask Genie... "spicy veg under ₹300 in 30m"'
              className="flex-1 rounded-xl border border-stone-200 bg-stone-50 px-3 py-2 text-sm text-stone-900 placeholder:text-stone-400"
            />
            <button
              type="submit"
              disabled={sending || !input.trim()}
              className="inline-flex items-center gap-1 rounded-xl bg-[#FC8019] px-3.5 py-2 text-sm font-bold text-white shadow-xs hover:bg-[#e86e0c] disabled:opacity-50"
            >
              <Send className="h-4 w-4" />
            </button>
          </form>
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
