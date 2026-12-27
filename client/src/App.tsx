import { useEffect, useMemo, useRef, useState, type FormEvent } from 'react';
import {
  Activity,
  AlertTriangle,
  ArrowLeft,
  Check,
  CloudSun,
  Clock,
  Copy,
  Flame,
  Headset,
  LogOut,
  MapPin,
  Mic,
  MicOff,
  Minus,
  Package,
  Play,
  Plus,
  RefreshCw,
  Search,
  Send,
  Settings,
  ShieldAlert,
  ShieldCheck,
  ShoppingBag,
  Sparkles,
  Square,
  Star,
  Store as StoreIcon,
  Terminal,
  Trash2,
  Users,
  Volume2,
  VolumeX,
} from 'lucide-react';
import { api, streamGenieChat } from './api';
import { AuthProfileModal } from './components/AuthProfileModal';
import { CareCrmPanel } from './components/CareCrmPanel';
import { getCuisineVisual, VegBadge } from './components/FoodMarks';
import { GroupOrderView } from './components/GroupOrderView';
import { LiveDeliveryRadar } from './components/LiveDeliveryRadar';
import { OrderTrackerCard } from './components/OrderTrackerCard';
import { ScenariosPanel, type DemoScenario } from './components/ScenariosPanel';
import { ToolTrace } from './components/ToolTrace';
import type {
  CartSummary,
  ChatMessage,
  CustomerCrmSummary,
  DishWithSafety,
  Order,
  PublicUser,
  RestaurantItem,
  TelemetryEvent,
  ToolTraceItem,
  WeatherForecast,
} from './types';

type CenterTab = 'kitchens' | 'orders' | 'care' | 'scenarios' | 'group' | 'mcp';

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

function nowIstTime(): string {
  return new Date().toLocaleTimeString('en-IN', {
    timeZone: 'Asia/Kolkata',
    hour12: false,
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
  });
}

export default function App() {
  const [token, setToken] = useState<string | null>(() => localStorage.getItem(STORAGE_TOKEN_KEY));
  const [user, setUser] = useState<PublicUser | null>(null);
  const [authModalMode, setAuthModalMode] = useState<'auth' | 'profile' | null>(null);

  const [istClock, setIstClock] = useState(() => nowIstTime());
  const [sessionId, setSessionId] = useState<string | undefined>(undefined);
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [input, setInput] = useState('');
  const [sending, setSending] = useState(false);

  const [centerTab, setCenterTab] = useState<CenterTab>('kitchens');
  const [cart, setCart] = useState<CartSummary | null>(null);
  const [orders, setOrders] = useState<Order[]>([]);
  const [crmSummary, setCrmSummary] = useState<CustomerCrmSummary | null>(null);
  const [telemetry, setTelemetry] = useState<TelemetryEvent[]>([]);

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

  function pushTelemetry(
    kind: TelemetryEvent['kind'],
    title: string,
    detail: string,
    severity: TelemetryEvent['severity'] = 'ok',
  ) {
    setTelemetry((prev) => [
      {
        id: `tel_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
        at: nowIstTime(),
        kind,
        title,
        detail,
        severity,
      },
      ...prev.slice(0, 29),
    ]);
  }

  useEffect(() => {
    const timer = setInterval(() => setIstClock(nowIstTime()), 1000);
    return () => clearInterval(timer);
  }, []);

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
    const [cartRes, ordersRes, sugRes, crmRes] = await Promise.all([
      api.getCart(activeToken),
      api.listOrders(activeToken),
      api.getSuggestions(activeToken, weather),
      api.getCrmSummary(activeToken),
    ]);
    setCart(cartRes);
    setOrders(ordersRes.orders);
    setCrmSummary(crmRes);
    setSuggestionsData({
      time_of_day: sugRes.context.time_of_day,
      weather_hint: sugRes.context.weather_hint,
      suggestions: sugRes.context.suggestions,
      forecast: sugRes.context.forecast,
      usualRestaurant: sugRes.memory.favorite_restaurants[0]?.restaurant_name,
    });
    if (sugRes.context.forecast) {
      pushTelemetry(
        'weather',
        `Weather Sync (${sugRes.context.forecast.source})`,
        `${sugRes.context.forecast.city}: ${sugRes.context.forecast.summary}`,
        'ok',
      );
    }
  };

  useEffect(() => {
    if (!token || !user) return;
    void refreshUserState(token);
    void loadRestaurants(token, catalogQuery, selectedCuisine, openOnly);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [token, user?.id, user?.city, user?.lat, user?.lng, user?.address, user?.diet, user?.allergens.join(','), weather]);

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
        pushTelemetry(
          'order',
          `SSE ${updated.status}`,
          `${updated.id} · ${updated.restaurant_name} · ₹${updated.total}`,
          updated.status === 'CANCELLED' ? 'warn' : 'ok',
        );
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
    setCenterTab('kitchens');
    try {
      const menu = await api.getMenu(token, rest.id);
      setSelectedMenu(menu.dishes);
      if (rest.injection_sanitized) {
        pushTelemetry(
          'guardrail',
          'Prompt Injection Stripped',
          `${rest.name} (${rest.id}) untrusted description neutralized`,
          'warn',
        );
      }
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
    pushTelemetry(
      'guardrail',
      'Session Authenticated',
      `${nextUser.city} · ${nextUser.diet.toUpperCase()} · Blocked: ${
        nextUser.allergens.join(', ') || 'none'
      }`,
      'ok',
    );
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
    setTelemetry([]);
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
        pushTelemetry('voice', 'Speaker Muted', 'TTS output silenced', 'ok');
      } else {
        setVoiceBanner('Speaker unmuted — Genie will read replies aloud.');
        pushTelemetry('voice', 'Speaker Enabled', 'TTS auto-read enabled', 'ok');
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
    setVoiceBanner('Listening live... speak in English or Hinglish (click mic to stop).');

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
            const isErr = Boolean(data.is_error);
            const name = String(data.name);
            const dur = Number(data.duration_ms ?? 0);
            const resObj =
              data.result && typeof data.result === 'object'
                ? (data.result as Record<string, unknown>)
                : null;
            const sanitized =
              resObj &&
              (('injection_sanitized' in resObj && resObj.injection_sanitized) ||
                (Array.isArray(resObj.restaurants) &&
                  resObj.restaurants.some(
                    (r) =>
                      r &&
                      typeof r === 'object' &&
                      (r as Record<string, unknown>).injection_sanitized,
                  )));

            pushTelemetry(
              isErr || sanitized ? 'guardrail' : 'mcp',
              `MCP ${name} (${dur}ms)`,
              isErr
                ? String(resObj?.message ?? 'Blocked by code guardrail')
                : sanitized
                  ? 'Returned results (prompt injection neutralized)'
                  : JSON.stringify(data.args ?? {}).slice(0, 90),
              isErr ? 'blocked' : sanitized ? 'warn' : 'ok',
            );

            setMessages((prev) =>
              prev.map((m) => {
                if (m.id !== assistantMsgId) return m;
                const updatedCalls = (m.tool_calls ?? []).map((tc) =>
                  tc.id === String(data.id)
                    ? {
                        ...tc,
                        pending: false,
                        result: data.result,
                        is_error: isErr,
                        duration_ms: dur,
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
          } else if (eventName === 'profile_updated') {
            const nextUser = data.user as PublicUser;
            setUser(nextUser);
            setSelectedRestaurant(null);
            setSelectedMenu([]);
            pushTelemetry(
              'location',
              'Genie Updated Profile',
              `${nextUser.city} · ${nextUser.address} · Budget ₹${nextUser.budget}`,
              'ok',
            );
          } else if (eventName === 'group_created') {
            const grp = data.group as { code?: string };
            if (grp?.code) {
              setGroupCode(grp.code);
              pushTelemetry('mcp', 'Genie Created Group Room', `Share link /?group=${grp.code}`, 'ok');
            }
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
      await api
        .getProfile(token)
        .then((p) => setUser(p.user))
        .catch(() => {});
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
      pushTelemetry(
        'mcp',
        'Cart Updated',
        `${dishId} qty=${nextQty} · Total ₹${nextCart.total}`,
        'ok',
      );
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Blocked by guardrails';
      setCatalogError(msg);
      pushTelemetry('guardrail', 'Guardrail Blocked Add', msg, 'blocked');
    }
  }

  async function handleUpdateLocation(loc: {
    address: string;
    city: string;
    lat: number;
    lng: number;
    sourceLabel?: string;
  }) {
    if (!token) return;
    const prevCity = user?.city;
    const res = await api.updateProfile(token, {
      address: loc.address,
      city: loc.city,
      lat: loc.lat,
      lng: loc.lng,
    });
    setUser(res.user);
    if (prevCity && prevCity !== res.user.city) {
      setSelectedRestaurant(null);
      setSelectedMenu([]);
    }
    pushTelemetry(
      'location',
      `Location Pinned (${loc.sourceLabel ?? 'map'})`,
      `${res.user.city} · ${res.user.address} (${res.user.lat.toFixed(4)}, ${res.user.lng.toFixed(4)})`,
      'ok',
    );
  }

  async function handleCreateGroupRoom() {
    if (!token) return;
    const room = await api.createGroupOrder(token, cart?.restaurant_id ?? undefined);
    setGroupCode(room.code);
    setCenterTab('group');
    pushTelemetry('mcp', 'Group Room Created', `Share code ${room.code}`, 'ok');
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
      'Move my delivery location to Indiranagar, Bengaluru',
      'Check live weather forecast & suggest matching safe dishes',
      'Start a shareable group order link for friends',
      'Where is my latest order right now? Show live status & ETA',
      'I had a missing item in my last order — check refund / credit',
      'Show my itemized receipt, total spend & Twiggy loyalty tier',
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
      <div className="min-h-screen bg-[#0E0D0B] p-6">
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

  const budgetTarget = user?.budget ?? 500;
  const cartTotal = cart?.total ?? 0;
  const budgetPct = Math.min(100, Math.round((cartTotal / budgetTarget) * 100));

  return (
    <div className="flex min-h-screen lg:h-screen flex-col bg-[#0E0D0B] text-[#F6F2EB]">
      {/* TOP REAL-TIME TELEMETRY RIBBON */}
      <header className="sticky top-0 z-30 border-b border-[#2A2620] bg-[#141210]/95 backdrop-blur-md px-4 py-2">
        <div className="mx-auto flex max-w-[1680px] flex-wrap items-center justify-between gap-2.5">
          <div className="flex items-center gap-3 min-w-0">
            <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-gradient-to-br from-[#FF6B2B] to-amber-500 font-black text-white shadow">
              TG
            </div>
            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-2">
                <h1 className="text-sm sm:text-base font-extrabold tracking-tight text-[#F6F2EB]">
                  Twiggy Genie
                </h1>
                <span className="inline-flex items-center gap-1 rounded-full bg-emerald-500/10 border border-emerald-500/30 px-2 py-0.5 text-[10px] font-mono font-bold text-emerald-300">
                  <span className="h-1.5 w-1.5 rounded-full bg-emerald-400" />
                  LIVE · {istClock} IST
                </span>
                <span className="hidden xl:inline-flex rounded-full bg-[#23201B] px-2 py-0.5 text-[10px] font-mono text-stone-400">
                  MCP /mcp Streamable HTTP
                </span>
              </div>
              {user && (
                <button
                  type="button"
                  onClick={() => setAuthModalMode('profile')}
                  className="flex items-center gap-1 text-[11px] text-stone-400 hover:text-[#FF8A54] truncate max-w-[320px]"
                >
                  <MapPin className="h-3 w-3 text-[#FF6B2B] shrink-0" />
                  <span className="font-semibold text-stone-200">{user.city}</span>
                  <span className="truncate">· {user.address}</span>
                </button>
              )}
            </div>
          </div>

          {user && (
            <div className="flex flex-wrap items-center gap-1.5 text-[11px]">
              {suggestionsData?.forecast && (
                <div className="hidden md:flex items-center gap-1.5 rounded-xl border border-sky-500/30 bg-sky-500/10 px-2.5 py-1 text-sky-200 font-mono">
                  <CloudSun className="h-3.5 w-3.5 text-sky-400" />
                  <span>{suggestionsData.forecast.summary}</span>
                  <button
                    type="button"
                    onClick={() => token && void refreshUserState(token)}
                    aria-label="Refresh weather forecast"
                    className="ml-0.5 hover:text-white"
                  >
                    <RefreshCw className="h-3 w-3" />
                  </button>
                </div>
              )}

              <span className="inline-flex items-center gap-1 rounded-xl border border-emerald-500/30 bg-emerald-500/10 px-2.5 py-1 font-bold text-emerald-300">
                <ShieldCheck className="h-3.5 w-3.5" />
                {user.diet.toUpperCase()}
              </span>
              {user.allergens.length > 0 && (
                <span className="rounded-xl border border-rose-500/30 bg-rose-500/10 px-2.5 py-1 font-semibold text-rose-300">
                  ✕ {user.allergens.join(', ')}
                </span>
              )}

              <label className="sr-only" htmlFor="weather-mode-select">
                Weather forecast mode
              </label>
              <select
                id="weather-mode-select"
                value={weather}
                onChange={(e) => setWeather(e.target.value)}
                className="rounded-xl border border-[#2A2620] bg-[#1C1915] px-2 py-1 text-[11px] font-medium text-stone-200"
              >
                <option value="auto">Live Weather</option>
                <option value="rainy">Sim: Rainy</option>
                <option value="hot">Sim: Hot</option>
                <option value="cool">Sim: Cool</option>
              </select>

              <button
                type="button"
                onClick={toggleSpeakerMute}
                aria-pressed={speakReplies}
                className={`inline-flex items-center gap-1 rounded-xl border px-2.5 py-1 font-semibold transition ${
                  speakReplies
                    ? 'border-emerald-500/40 bg-emerald-500/15 text-emerald-300'
                    : 'border-[#2A2620] bg-[#1C1915] text-stone-400 hover:text-stone-200'
                }`}
              >
                {speakReplies ? <Volume2 className="h-3.5 w-3.5" /> : <VolumeX className="h-3.5 w-3.5" />}
                {isSpeaking ? 'Speaking' : speakReplies ? 'Speaker On' : 'Muted'}
              </button>

              <button
                type="button"
                onClick={() => setAuthModalMode('profile')}
                className="inline-flex items-center gap-1 rounded-xl border border-[#2A2620] bg-[#1C1915] px-2.5 py-1 font-semibold text-stone-300 hover:border-[#FF6B2B]"
              >
                <Settings className="h-3.5 w-3.5" />
                <span className="hidden sm:inline">Firewall</span>
              </button>
              <button
                type="button"
                onClick={handleLogout}
                aria-label="Log out"
                className="inline-flex items-center rounded-xl border border-[#2A2620] bg-[#1C1915] p-1.5 text-stone-400 hover:text-white"
              >
                <LogOut className="h-3.5 w-3.5" />
              </button>
            </div>
          )}
        </div>
      </header>

      {/* 3-ZONE REAL-TIME AI MISSION CONTROL */}
      <div className="mx-auto grid w-full max-w-[1680px] flex-1 grid-cols-1 lg:grid-cols-12 overflow-hidden">
        {/* ZONE 1 (LEFT 4 cols): GENIE AI COMMAND STREAM */}
        <section
          aria-label="Genie AI Assistant"
          className="lg:col-span-4 flex flex-col border-b lg:border-b-0 lg:border-r border-[#2A2620] bg-[#13110E] min-h-[420px] lg:min-h-0"
        >
          <div className="flex items-center justify-between border-b border-[#2A2620] px-3.5 py-2.5">
            <div className="flex items-center gap-2">
              <Sparkles className="h-4 w-4 text-[#FF6B2B]" />
              <span className="text-xs font-bold uppercase tracking-wider text-[#F6F2EB]">
                Genie AI Stream
              </span>
            </div>
            <button
              type="button"
              onClick={() => {
                stopSpeech();
                setFollowUpChips([]);
                setSessionId(undefined);
                setMessages([]);
              }}
              className="rounded-lg border border-[#2A2620] bg-[#1C1915] px-2.5 py-1 text-[11px] font-semibold text-stone-300 hover:border-[#FF6B2B] hover:text-white"
            >
              + New Session
            </button>
          </div>

          <div className="flex-1 overflow-y-auto p-3.5 space-y-3">
            {messages.length === 0 && (
              <div className="space-y-3 pt-1">
                <div className="rounded-2xl border border-[#FF6B2B]/30 bg-gradient-to-br from-[#FF6B2B]/15 via-[#1B1713] to-[#161411] p-3.5 text-xs text-stone-300">
                  <div className="font-bold text-[#F6F2EB] mb-1">
                    AI Command Mode · {user?.city ?? 'Ready'}
                  </div>
                  Speak or type constraints naturally — Genie queries real MCP tools, enforces{' '}
                  <strong className="text-emerald-300">{user?.diet}</strong>
                  {user && user.allergens.length > 0
                    ? ` & blocks ${user.allergens.join(', ')}`
                    : ''}
                  , previews carts with cryptographic confirmation IDs, and dispatches live.
                </div>

                <div className="space-y-1.5">
                  <div className="text-[10px] font-mono uppercase tracking-wider text-stone-500 px-1">
                    Instant Prompts
                  </div>
                  {quickPrompts.map((qp) => (
                    <button
                      key={qp}
                      type="button"
                      onClick={() => void sendChatMessage(qp)}
                      className="block w-full rounded-xl border border-[#2A2620] bg-[#181613] px-3 py-2 text-left text-xs text-stone-300 hover:border-[#FF6B2B] hover:text-white transition"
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
                    className={`rounded-2xl px-3.5 py-2.5 text-xs sm:text-[13px] ${
                      m.role === 'user'
                        ? 'max-w-[88%] bg-[#FF6B2B] text-white font-semibold shadow-sm'
                        : 'w-full border border-[#2A2620] bg-[#191714] text-stone-200'
                    }`}
                  >
                    {m.role === 'assistant' && m.tool_calls && m.tool_calls.length > 0 && (
                      <ToolTrace calls={m.tool_calls} />
                    )}

                    <div className="whitespace-pre-wrap leading-relaxed">
                      {m.content || (m.role === 'assistant' && sending ? 'Executing MCP plan...' : '')}
                    </div>

                    {linkedOrder && (
                      <div className="mt-2.5">
                        <OrderTrackerCard
                          order={linkedOrder}
                          compact
                          onCancel={(id) => token && void api.cancelOrder(token, id)}
                        />
                      </div>
                    )}

                    {m.metrics && (
                      <div className="mt-2 flex items-center justify-between gap-2 text-[10px] font-mono text-stone-500 border-t border-[#2A2620] pt-1.5">
                        <div className="flex items-center gap-2">
                          <span>{m.metrics.tool_calls_count} tools</span>
                          <span>{m.metrics.latency_ms}ms</span>
                          <span>{m.metrics.total_tokens}t</span>
                          <span>${m.metrics.estimated_cost_usd.toFixed(5)}</span>
                        </div>
                        {m.role === 'assistant' && m.content && (
                          <button
                            type="button"
                            onClick={() =>
                              speakingMsgId === m.id ? stopSpeech() : speakText(m.content, m.id)
                            }
                            className="inline-flex items-center gap-1 rounded px-1.5 py-0.5 text-stone-300 hover:bg-[#26231E] hover:text-emerald-300"
                          >
                            {speakingMsgId === m.id ? (
                              <>
                                <Square className="h-2.5 w-2.5 text-rose-400" /> Stop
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

          {(voiceBanner || followUpChips.length > 0) && (
            <div
              aria-live="polite"
              className="border-t border-[#2A2620] bg-[#161411] px-3 py-1.5 flex flex-wrap items-center justify-between gap-2 text-xs"
            >
              {voiceBanner && (
                <span className="text-amber-300 font-medium flex items-center gap-2">
                  {voiceBanner}
                  {isSpeaking && (
                    <button
                      type="button"
                      onClick={stopSpeech}
                      className="rounded bg-rose-500/20 px-2 py-0.5 text-[11px] font-bold text-rose-300"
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
                      className="rounded-full border border-[#2A2620] bg-[#1F1C18] px-2.5 py-0.5 text-[11px] font-semibold text-stone-200 hover:border-[#FF6B2B] disabled:opacity-50"
                    >
                      {chip}
                    </button>
                  ))}
                </div>
              )}
            </div>
          )}

          <form
            onSubmit={(e: FormEvent) => {
              e.preventDefault();
              void sendChatMessage();
            }}
            className="border-t border-[#2A2620] bg-[#161411] p-3 flex items-center gap-2"
          >
            <button
              type="button"
              onClick={toggleVoiceInput}
              title={listening ? 'Stop Microphone' : 'Voice Command (English / Hinglish)'}
              aria-label={listening ? 'Stop voice input' : 'Start voice input'}
              className={`rounded-xl border p-2.5 transition ${
                listening
                  ? 'border-rose-500 bg-rose-500/20 text-rose-300 animate-pulse'
                  : 'border-[#2A2620] bg-[#0E0D0B] text-stone-300 hover:border-[#FF6B2B]'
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
                  ? 'border-emerald-500/40 bg-emerald-500/15 text-emerald-300'
                  : 'border-[#2A2620] bg-[#0E0D0B] text-stone-500 hover:text-stone-300'
              }`}
            >
              {speakReplies ? <Volume2 className="h-4 w-4" /> : <VolumeX className="h-4 w-4" />}
            </button>
            <input
              type="text"
              aria-label="Command Genie"
              value={input}
              onChange={(e) => setInput(e.target.value)}
              placeholder='Command Genie... "spicy veg under ₹300"'
              className="flex-1 rounded-xl border border-[#2A2620] bg-[#0E0D0B] px-3 py-2 text-sm text-[#F6F2EB] placeholder:text-stone-500"
            />
            <button
              type="submit"
              disabled={sending || !input.trim()}
              className="inline-flex items-center justify-center rounded-xl bg-[#FF6B2B] px-3.5 py-2.5 text-sm font-bold text-white hover:bg-[#e85d22] disabled:opacity-50"
            >
              <Send className="h-4 w-4" />
            </button>
          </form>
        </section>

        {/* ZONE 2 (CENTER 5 cols): LIVE RADAR + DYNAMIC CONTEXT CANVAS */}
        <main className="lg:col-span-5 overflow-y-auto p-3.5 space-y-3.5 bg-[#0E0D0B]">
          {/* Live Dispatch Radar & Location Service */}
          <LiveDeliveryRadar
            user={user}
            restaurants={restaurants}
            selectedRestaurant={selectedRestaurant}
            activeOrder={activeOrder}
            onSelectRestaurant={(r) => void openRestaurantMenu(r)}
            onUpdateLocation={handleUpdateLocation}
          />

          {/* Active Live Order Stepper */}
          {activeOrder && (
            <OrderTrackerCard
              order={activeOrder}
              onCancel={(id) => token && void api.cancelOrder(token, id)}
            />
          )}

          {/* Weather & Real-Time Suggestion Bar */}
          {suggestionsData && (
            <div className="flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-[#2A2620] bg-[#161411] px-3.5 py-2.5 text-xs">
              <div className="space-y-0.5">
                <div className="flex items-center gap-1.5 font-semibold text-sky-300">
                  <CloudSun className="h-3.5 w-3.5" />
                  <span>{suggestionsData.weather_hint}</span>
                </div>
                {suggestionsData.forecast?.next_3h_forecast && (
                  <div className="flex flex-wrap items-center gap-1.5 text-[10px] font-mono text-stone-400">
                    {suggestionsData.forecast.next_3h_forecast.map((s) => (
                      <span key={s.time} className="rounded bg-[#1F1C18] px-1.5 py-0.5">
                        {s.time} {s.temp_c}°C ({s.rain_prob}%)
                      </span>
                    ))}
                  </div>
                )}
              </div>
              <button
                type="button"
                onClick={() =>
                  void sendChatMessage(
                    `Check live weather in ${user?.city ?? 'my city'} and recommend a safe dish under ₹350`,
                  )
                }
                className="rounded-xl bg-[#FF6B2B]/15 border border-[#FF6B2B]/40 px-3 py-1.5 text-[11px] font-bold text-[#FF8A54] hover:bg-[#FF6B2B] hover:text-white transition"
              >
                Weather Match
              </button>
            </div>
          )}

          {/* Center Canvas Switcher */}
          <nav
            aria-label="Workspace panels"
            className="flex flex-wrap items-center gap-1.5 border-b border-[#2A2620] pb-2"
          >
            {[
              { id: 'kitchens' as const, label: 'Live Kitchens', icon: StoreIcon },
              { id: 'orders' as const, label: `Orders (${orders.length})`, icon: Package },
              {
                id: 'care' as const,
                label: crmSummary ? `Care (${crmSummary.tickets.length})` : 'Care & CRM',
                icon: Headset,
              },
              { id: 'scenarios' as const, label: 'Use Cases', icon: Sparkles },
              { id: 'group' as const, label: 'Group', icon: Users },
              { id: 'mcp' as const, label: 'MCP', icon: Terminal },
            ].map((tab) => {
              const Icon = tab.icon;
              const active = centerTab === tab.id;
              return (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setCenterTab(tab.id)}
                  aria-current={active ? 'page' : undefined}
                  className={`inline-flex items-center gap-1.5 rounded-xl px-3 py-1.5 text-xs font-bold transition ${
                    active
                      ? 'bg-[#FF6B2B] text-white'
                      : 'bg-[#161411] text-stone-400 border border-[#2A2620] hover:text-white'
                  }`}
                >
                  <Icon className="h-3.5 w-3.5" />
                  {tab.label}
                </button>
              );
            })}
          </nav>

          {/* KITCHENS & MENU DRILL-DOWN */}
          {centerTab === 'kitchens' && (
            <div className="space-y-3">
              {!selectedRestaurant ? (
                <>
                  <div className="flex flex-wrap items-center gap-2">
                    <form
                      onSubmit={(e) => {
                        e.preventDefault();
                        void loadRestaurants(token, catalogQuery, selectedCuisine, openOnly);
                      }}
                      className="flex flex-1 min-w-[200px] items-center gap-2 rounded-xl border border-[#2A2620] bg-[#161411] px-3 py-1.5"
                    >
                      <Search className="h-3.5 w-3.5 text-stone-500 shrink-0" />
                      <input
                        type="search"
                        aria-label="Filter kitchens or dishes"
                        value={catalogQuery}
                        onChange={(e) => setCatalogQuery(e.target.value)}
                        placeholder={`Filter kitchens in ${user?.city ?? 'city'}...`}
                        className="w-full bg-transparent text-xs text-[#F6F2EB] outline-none placeholder:text-stone-500"
                      />
                      <button
                        type="submit"
                        className="rounded-lg bg-[#23201B] px-2.5 py-1 text-[11px] font-bold text-[#FF8A54] hover:bg-[#FF6B2B] hover:text-white"
                      >
                        Go
                      </button>
                    </form>
                    <button
                      type="button"
                      onClick={() => setOpenOnly((v) => !v)}
                      aria-pressed={openOnly}
                      className={`rounded-xl border px-3 py-1.5 text-xs font-bold ${
                        openOnly
                          ? 'border-emerald-500/40 bg-emerald-500/15 text-emerald-300'
                          : 'border-[#2A2620] bg-[#161411] text-stone-400'
                      }`}
                    >
                      Open Only
                    </button>
                  </div>

                  <div className="flex items-center gap-1.5 overflow-x-auto pb-1">
                    {CUISINES.map((c) => {
                      const active = selectedCuisine === c;
                      const vis = c === 'All' ? null : getCuisineVisual(c);
                      return (
                        <button
                          key={c}
                          type="button"
                          onClick={() => setSelectedCuisine(c)}
                          aria-pressed={active}
                          className={`inline-flex shrink-0 items-center gap-1 rounded-full px-2.5 py-1 text-[11px] font-semibold transition ${
                            active
                              ? 'bg-[#FF6B2B] text-white'
                              : 'bg-[#161411] border border-[#2A2620] text-stone-400 hover:text-white'
                          }`}
                        >
                          {vis && <span aria-hidden="true">{vis.emoji}</span>}
                          {c}
                        </button>
                      );
                    })}
                  </div>

                  {catalogError && (
                    <div role="alert" className="rounded-xl border border-rose-500/40 bg-rose-950/30 px-3 py-2 text-xs text-rose-300">
                      {catalogError}
                    </div>
                  )}

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                    {restaurants.map((r) => {
                      const vis = getCuisineVisual(r.cuisine);
                      return (
                        <article
                          key={r.id}
                          className={`rounded-2xl border border-[#2A2620] bg-[#161411] p-3 flex flex-col justify-between gap-2 hover:border-[#FF6B2B]/50 transition ${
                            !r.is_open ? 'opacity-65' : ''
                          }`}
                        >
                          <div className="space-y-1.5">
                            <header className="flex items-start justify-between gap-2">
                              <div className="flex items-center gap-2 min-w-0">
                                <span className="text-lg shrink-0" aria-hidden="true">
                                  {vis.emoji}
                                </span>
                                <div className="min-w-0">
                                  <h3 className="font-bold text-[#F6F2EB] text-sm truncate">
                                    {r.name}
                                  </h3>
                                  <div className="text-[11px] text-stone-400">
                                    {r.cuisine} · {r.distance_km}km · ~{r.min_eta_minutes}m
                                  </div>
                                </div>
                              </div>
                              <span className="inline-flex shrink-0 items-center gap-0.5 rounded-lg bg-emerald-500/15 border border-emerald-500/30 px-1.5 py-0.5 text-[11px] font-mono font-bold text-emerald-300">
                                <Star className="h-3 w-3 fill-emerald-300" />
                                {r.rating}
                              </span>
                            </header>

                            <p className="text-[11px] text-stone-400 line-clamp-1">
                              {r.matching_safe_dishes[0]
                                ? `Top safe: ${r.matching_safe_dishes[0].name} (₹${r.matching_safe_dishes[0].price})`
                                : r.description}
                            </p>
                          </div>

                          <footer className="flex items-center justify-between border-t border-[#2A2620] pt-2 text-[11px]">
                            <div className="flex items-center gap-1.5">
                              {!r.is_open && (
                                <span className="rounded bg-rose-500/15 px-1.5 py-0.5 text-[10px] font-bold text-rose-300">
                                  CLOSED
                                </span>
                              )}
                              {r.injection_sanitized && (
                                <span className="inline-flex items-center gap-1 rounded bg-amber-500/15 px-1.5 py-0.5 text-[10px] font-semibold text-amber-300">
                                  <ShieldAlert className="h-2.5 w-2.5" /> Shielded
                                </span>
                              )}
                            </div>
                            <button
                              type="button"
                              onClick={() => void openRestaurantMenu(r)}
                              className="font-bold text-[#FF8A54] hover:text-white"
                            >
                              Inspect Menu →
                            </button>
                          </footer>
                        </article>
                      );
                    })}
                  </div>
                </>
              ) : (
                <div className="space-y-3">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <button
                      type="button"
                      onClick={() => setSelectedRestaurant(null)}
                      className="inline-flex items-center gap-1.5 rounded-xl border border-[#2A2620] bg-[#161411] px-3 py-1.5 text-xs font-bold text-stone-200 hover:border-[#FF6B2B]"
                    >
                      <ArrowLeft className="h-3.5 w-3.5" /> Back to Radar
                    </button>
                    <button
                      type="button"
                      onClick={() => setSafeOnly((v) => !v)}
                      aria-pressed={safeOnly}
                      className={`inline-flex items-center gap-1.5 rounded-xl border px-3 py-1.5 text-xs font-bold ${
                        safeOnly
                          ? 'border-emerald-500/40 bg-emerald-500/15 text-emerald-300'
                          : 'border-[#2A2620] bg-[#161411] text-stone-400'
                      }`}
                    >
                      <ShieldCheck className="h-3.5 w-3.5" />
                      {safeOnly ? 'Safe Only' : 'All Dishes'}
                    </button>
                  </div>

                  <div className="rounded-2xl border border-[#2A2620] bg-[#161411] p-3.5">
                    <div className="flex items-center justify-between gap-2">
                      <div>
                        <h2 className="font-extrabold text-[#F6F2EB] text-base">
                          {selectedRestaurant.name}
                        </h2>
                        <p className="text-xs text-stone-400">
                          {selectedRestaurant.cuisine} · {selectedRestaurant.distance_km}km ·{' '}
                          {selectedRestaurant.open_hours}
                        </p>
                      </div>
                      {!selectedRestaurant.is_open && (
                        <span className="rounded-full bg-rose-500/20 px-2.5 py-0.5 text-[11px] font-bold text-rose-300">
                          CLOSED
                        </span>
                      )}
                    </div>
                    <p className="text-xs text-stone-400 mt-1.5">{selectedRestaurant.description}</p>
                  </div>

                  {catalogError && (
                    <div role="alert" className="rounded-xl border border-rose-500/40 bg-rose-950/30 px-3 py-2 text-xs text-rose-300">
                      {catalogError}
                    </div>
                  )}

                  <div className="space-y-2">
                    {visibleMenu.map((d) => {
                      const inCartQty = cartQtyMap.get(d.id) ?? 0;
                      const diffRest =
                        cart &&
                        cart.items.length > 0 &&
                        cart.restaurant_id !== selectedRestaurant.id;

                      return (
                        <article
                          key={d.id}
                          className={`flex items-center justify-between gap-3 rounded-2xl border p-3 ${
                            d.safe_for_user
                              ? 'border-[#2A2620] bg-[#161411]'
                              : 'border-rose-500/30 bg-rose-950/15'
                          }`}
                        >
                          <div className="space-y-0.5 min-w-0">
                            <div className="flex items-center gap-2">
                              <VegBadge vegType={d.veg_type} jain={d.jain_friendly} />
                              <h3 className="font-bold text-sm text-[#F6F2EB] truncate">
                                {d.name}
                              </h3>
                            </div>
                            <div className="flex flex-wrap items-center gap-2.5 text-[11px] font-mono text-stone-400">
                              <span className="font-bold text-[#F6F2EB]">₹{d.price}</span>
                              <span className="inline-flex items-center gap-0.5">
                                <Clock className="h-3 w-3" /> {d.delivery_eta_minutes}m
                              </span>
                              <span className="inline-flex items-center gap-0.5">
                                <Flame className="h-3 w-3 text-[#FF6B2B]" /> {d.spice_level}/5
                              </span>
                              {d.allergens.length > 0 && (
                                <span className="text-stone-500">[{d.allergens.join(', ')}]</span>
                              )}
                            </div>
                            {!d.safe_for_user && (
                              <p className="text-[11px] text-rose-300">{d.blocked_reasons[0]}</p>
                            )}
                          </div>

                          <div className="shrink-0">
                            {inCartQty > 0 ? (
                              <div className="inline-flex items-center rounded-xl border border-emerald-500/40 bg-emerald-500/15 text-emerald-300 font-bold text-xs">
                                <button
                                  type="button"
                                  aria-label={`Decrease quantity of ${d.name}`}
                                  onClick={() => void handleMenuDishDelta(d.id, inCartQty - 1)}
                                  className="px-2 py-1 hover:bg-emerald-500/20 rounded-l-xl"
                                >
                                  <Minus className="h-3.5 w-3.5" />
                                </button>
                                <span className="px-2 font-mono">{inCartQty}</span>
                                <button
                                  type="button"
                                  aria-label={`Increase quantity of ${d.name}`}
                                  onClick={() => void handleMenuDishDelta(d.id, inCartQty + 1)}
                                  className="px-2 py-1 hover:bg-emerald-500/20 rounded-r-xl"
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
                                className={`rounded-xl border px-3 py-1.5 text-xs font-bold transition ${
                                  d.safe_for_user && selectedRestaurant.is_open
                                    ? 'border-emerald-500/40 bg-emerald-500/15 text-emerald-300 hover:bg-emerald-500 hover:text-stone-950'
                                    : 'border-[#2A2620] bg-[#1F1C18] text-stone-400 hover:border-rose-500 hover:text-rose-300'
                                }`}
                              >
                                {diffRest ? 'Replace' : '+ Add'}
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

          {centerTab === 'orders' && (
            <div className="space-y-2.5">
              {orders.length === 0 ? (
                <div className="rounded-2xl border border-dashed border-[#2A2620] bg-[#161411] p-6 text-center text-xs text-stone-500">
                  No orders yet. Place an order via Genie or Kitchens to watch live SSE dispatch.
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

          {centerTab === 'care' && (
            <CareCrmPanel
              token={token}
              summary={crmSummary}
              onAskGenie={(promptText) => void sendChatMessage(promptText)}
              onTicketCreated={async (created) => {
                pushTelemetry(
                  created.status === 'PRIORITY_ESCALATED' ? 'guardrail' : 'order',
                  `Care Ticket ${created.status}`,
                  `${created.id} · ${created.subject}${
                    created.credit_amount_inr > 0 ? ` (+₹${created.credit_amount_inr} credit)` : ''
                  }`,
                  created.status === 'PRIORITY_ESCALATED' ? 'warn' : 'ok',
                );
                if (token) await refreshUserState(token);
              }}
            />
          )}

          {centerTab === 'scenarios' && (
            <ScenariosPanel
              city={user?.city ?? 'Bengaluru'}
              forecast={suggestionsData?.forecast}
              onRunScenario={(sc, applyPreset) => void handleRunScenario(sc, applyPreset)}
              onCreateGroupOrder={() => void handleCreateGroupRoom()}
            />
          )}

          {centerTab === 'group' && (
            <div>
              {!groupCode ? (
                <div className="rounded-2xl border border-[#2A2620] bg-[#161411] p-6 text-center space-y-3">
                  <Users className="mx-auto h-7 w-7 text-[#FF6B2B]" />
                  <h2 className="text-sm font-bold text-[#F6F2EB]">Group Order Room</h2>
                  <p className="text-xs text-stone-400">
                    Share a live link so friends add dishes into one basket guarded by your firewall.
                  </p>
                  <button
                    type="button"
                    onClick={() => void handleCreateGroupRoom()}
                    className="rounded-xl bg-[#FF6B2B] px-4 py-2 text-xs font-bold text-white hover:bg-[#e85d22]"
                  >
                    Create Shareable Link
                  </button>
                </div>
              ) : (
                <GroupOrderView
                  code={groupCode}
                  token={token}
                  isHostView={true}
                  onImportedToCart={() => token && void refreshUserState(token)}
                />
              )}
            </div>
          )}

          {centerTab === 'mcp' && (
            <div className="rounded-2xl border border-[#2A2620] bg-[#161411] p-4 space-y-2.5 text-xs">
              <div className="flex items-center justify-between">
                <div>
                  <h2 className="text-sm font-bold text-[#F6F2EB]">
                    Streamable HTTP MCP Endpoint
                  </h2>
                  <p className="text-stone-400">
                    Connect Claude Desktop, Cursor, or MCP Inspector to{' '}
                    <code className="text-[#FF8A54]">{window.location.origin}/mcp</code>
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => {
                    void navigator.clipboard.writeText(mcpSnippet);
                    setCopiedMcp(true);
                    setTimeout(() => setCopiedMcp(false), 1800);
                  }}
                  className="inline-flex items-center gap-1 rounded-xl border border-[#2A2620] bg-[#1F1C18] px-2.5 py-1.5 font-semibold text-stone-200 hover:border-[#FF6B2B]"
                >
                  {copiedMcp ? (
                    <Check className="h-3.5 w-3.5 text-emerald-400" />
                  ) : (
                    <Copy className="h-3.5 w-3.5" />
                  )}
                  {copiedMcp ? 'Copied' : 'Copy'}
                </button>
              </div>
              <pre className="overflow-x-auto rounded-xl bg-[#0B0A08] border border-[#2A2620] p-3 font-mono text-[11px] text-emerald-300">
                {mcpSnippet}
              </pre>
            </div>
          )}
        </main>

        {/* ZONE 3 (RIGHT 3 cols): GUARDED CART + BUDGET GAUGE + LIVE MCP AUDIT TELEMETRY */}
        <aside
          aria-label="Live Basket and Telemetry"
          className="lg:col-span-3 flex flex-col border-t lg:border-t-0 lg:border-l border-[#2A2620] bg-[#13110E] min-h-[360px] lg:min-h-0"
        >
          {/* Guarded Cart Panel */}
          <div className="border-b border-[#2A2620] p-3.5 space-y-3">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2">
                <ShoppingBag className="h-4 w-4 text-[#FF6B2B]" />
                <h2 className="text-xs font-bold uppercase tracking-wider text-[#F6F2EB]">
                  Guarded Cart ({cart?.item_count ?? 0})
                </h2>
              </div>
              {cart && cart.items.length > 0 && (
                <button
                  type="button"
                  onClick={() => token && void api.clearCart(token).then(setCart)}
                  className="inline-flex items-center gap-1 text-[11px] font-semibold text-rose-400 hover:text-rose-300"
                >
                  <Trash2 className="h-3 w-3" /> Clear
                </button>
              )}
            </div>

            {/* Budget & ₹2,000 Safety Meter */}
            <div className="rounded-xl border border-[#2A2620] bg-[#0E0D0B] p-2.5 space-y-1.5 text-[11px]">
              <div className="flex items-center justify-between font-mono">
                <span className="text-stone-400">Budget Meter</span>
                <span
                  className={`font-bold tabular-nums ${
                    cartTotal > 2000
                      ? 'text-rose-400'
                      : cartTotal > budgetTarget
                        ? 'text-amber-300'
                        : 'text-emerald-400'
                  }`}
                >
                  ₹{cartTotal} / ₹{budgetTarget}
                </span>
              </div>
              <div className="h-1.5 w-full overflow-hidden rounded-full bg-[#24201B]">
                <div
                  className={`h-full transition-all duration-300 ${
                    cartTotal > 2000
                      ? 'bg-rose-500'
                      : cartTotal > budgetTarget
                        ? 'bg-amber-400'
                        : 'bg-emerald-500'
                  }`}
                  style={{ width: `${budgetPct}%` }}
                />
              </div>
              <div className="flex justify-between text-[10px] font-mono text-stone-500">
                <span>₹0</span>
                <span>2x Confirm Gate: ₹2,000</span>
              </div>
            </div>

            {!cart || cart.items.length === 0 ? (
              <div className="rounded-xl border border-dashed border-[#2A2620] p-4 text-center text-xs text-stone-500">
                Basket empty — command Genie or add dishes from the radar.
              </div>
            ) : (
              <div className="space-y-2">
                <div className="flex items-center justify-between text-xs">
                  <span className="font-bold text-[#F6F2EB] truncate">{cart.restaurant_name}</span>
                  <span className="font-mono text-emerald-300 shrink-0">
                    ETA {cart.delivery_eta_minutes}m
                  </span>
                </div>

                <div className="max-h-44 overflow-y-auto space-y-1.5 pr-0.5">
                  {cart.items.map((item) => (
                    <div
                      key={item.dish_id}
                      className="flex items-center justify-between rounded-xl border border-[#2A2620] bg-[#181613] px-2.5 py-2 text-xs"
                    >
                      <div className="min-w-0 pr-2">
                        <div className="font-semibold text-[#F6F2EB] truncate">
                          {item.dish_name}
                        </div>
                        <div className="text-[10px] font-mono text-stone-400">
                          ₹{item.unit_price} · spice {item.spice_level}/5
                        </div>
                      </div>
                      <div className="flex items-center gap-1 shrink-0">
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
                          className="rounded border border-[#2A2620] bg-[#0E0D0B] p-1 hover:border-[#FF6B2B]"
                        >
                          <Minus className="h-2.5 w-2.5" />
                        </button>
                        <span className="w-4 text-center font-mono font-bold">
                          {item.quantity}
                        </span>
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
                          className="rounded border border-[#2A2620] bg-[#0E0D0B] p-1 hover:border-[#FF6B2B]"
                        >
                          <Plus className="h-2.5 w-2.5" />
                        </button>
                        <span className="w-10 text-right font-mono font-bold text-[#F6F2EB]">
                          ₹{item.line_total}
                        </span>
                      </div>
                    </div>
                  ))}
                </div>

                {cart.requires_high_value_confirmation && (
                  <div className="flex items-center gap-1.5 rounded-xl border border-rose-500/40 bg-rose-500/15 px-2.5 py-1.5 text-[11px] font-semibold text-rose-300">
                    <AlertTriangle className="h-3.5 w-3.5 shrink-0" />
                    Above ₹2,000 — requires second explicit confirmation
                  </div>
                )}

                <button
                  type="button"
                  onClick={() => void sendChatMessage('Preview my cart order')}
                  className="w-full rounded-xl bg-[#FF6B2B] py-2 text-xs font-bold text-white hover:bg-[#e85d22] transition"
                >
                  Preview & Confirm Order (₹{cart.total})
                </button>
              </div>
            )}
          </div>

          {/* Live MCP & Guardrail Telemetry Stream */}
          <div className="flex flex-1 flex-col min-h-0 p-3.5">
            <div className="flex items-center justify-between mb-2">
              <div className="flex items-center gap-1.5">
                <Activity className="h-3.5 w-3.5 text-emerald-400" />
                <h2 className="text-xs font-bold uppercase tracking-wider text-[#F6F2EB]">
                  Real-Time Audit Feed
                </h2>
              </div>
              <span className="text-[10px] font-mono text-stone-500">
                {telemetry.length} events
              </span>
            </div>

            <div
              aria-live="polite"
              className="flex-1 overflow-y-auto space-y-1.5 pr-0.5 font-mono text-[11px]"
            >
              {telemetry.length === 0 ? (
                <div className="rounded-xl border border-dashed border-[#2A2620] p-3 text-center text-stone-500">
                  Waiting for live MCP tool calls, guardrails, and SSE order events...
                </div>
              ) : (
                telemetry.map((ev) => (
                  <div
                    key={ev.id}
                    className={`rounded-xl border px-2.5 py-1.5 ${
                      ev.severity === 'blocked'
                        ? 'border-rose-500/40 bg-rose-950/25 text-rose-200'
                        : ev.severity === 'warn'
                          ? 'border-amber-500/35 bg-amber-950/20 text-amber-200'
                          : 'border-[#2A2620] bg-[#171512] text-stone-300'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2 text-[10px]">
                      <span className="font-bold text-[#FF8A54]">{ev.title}</span>
                      <span className="text-stone-500 tabular-nums">{ev.at}</span>
                    </div>
                    <div className="text-[10px] text-stone-400 truncate mt-0.5">{ev.detail}</div>
                  </div>
                ))
              )}
            </div>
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
