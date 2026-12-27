import { useEffect, useId, useMemo, useState } from 'react';
import {
  Bike,
  Crosshair,
  Loader2,
  Pause,
  Play,
  Radio,
  Search,
  ShieldAlert,
  Sparkles,
  X,
} from 'lucide-react';
import { api } from '../api';
import type {
  DeliveryRouteResult,
  LocationSuggestion,
  Order,
  OrderStatus,
  PublicUser,
  RestaurantItem,
  ReverseGeocodeResult,
} from '../types';

const STATUS_PROGRESS: Record<OrderStatus, number> = {
  PLACED: 0.12,
  ACCEPTED: 0.34,
  PREPARING: 0.56,
  OUT_FOR_DELIVERY: 0.82,
  DELIVERED: 1.0,
  CANCELLED: 0,
};

function formatCountdown(secondsLeft: number): string {
  const s = Math.max(0, Math.floor(secondsLeft));
  const m = Math.floor(s / 60);
  const rem = s % 60;
  return `${String(m).padStart(2, '0')}:${String(rem).padStart(2, '0')}`;
}

export function LiveDeliveryRadar({
  user,
  restaurants,
  selectedRestaurant,
  activeOrder,
  onSelectRestaurant,
  onUpdateLocation,
}: {
  user: PublicUser | null;
  restaurants: RestaurantItem[];
  selectedRestaurant: RestaurantItem | null;
  activeOrder: Order | null;
  onSelectRestaurant: (r: RestaurantItem) => void;
  onUpdateLocation?: (loc: {
    address: string;
    city: string;
    lat: number;
    lng: number;
    sourceLabel?: string;
  }) => Promise<void>;
}) {
  const searchListId = useId();
  const [motionEnabled, setMotionEnabled] = useState(true);
  const [nowMs, setNowMs] = useState(() => Date.now());

  const [locQuery, setLocQuery] = useState('');
  const [locResults, setLocResults] = useState<LocationSuggestion[]>([]);
  const [locSearching, setLocSearching] = useState(false);
  const [showDropdown, setShowDropdown] = useState(false);

  const [hubs, setHubs] = useState<LocationSuggestion[]>([]);
  const [gpsLoading, setGpsLoading] = useState(false);
  const [locationNotice, setLocationNotice] = useState('');
  const [outOfZoneGps, setOutOfZoneGps] = useState<ReverseGeocodeResult | null>(null);
  const [route, setRoute] = useState<DeliveryRouteResult | null>(null);

  useEffect(() => {
    const id = setInterval(() => setNowMs(Date.now()), 1000);
    return () => clearInterval(id);
  }, []);

  const userLat = user?.lat ?? 12.96801;
  const userLng = user?.lng ?? 77.5871;
  const userCity = user?.city ?? 'Bengaluru';

  // Load curated city neighborhoods for quick relocation
  useEffect(() => {
    let active = true;
    api
      .getLocationHubs(userCity)
      .then((res) => {
        if (active) setHubs(res.hubs);
      })
      .catch(() => {
        if (active) setHubs([]);
      });
    return () => {
      active = false;
    };
  }, [userCity]);

  // Debounced geocoding search via backend /api/location/search
  useEffect(() => {
    const q = locQuery.trim();
    if (q.length < 2) {
      setLocResults([]);
      return;
    }
    let cancelled = false;
    const timer = setTimeout(() => {
      setLocSearching(true);
      api
        .searchLocations(q, userCity)
        .then((res) => {
          if (!cancelled) {
            setLocResults(res.results);
            setShowDropdown(true);
          }
        })
        .catch(() => {
          if (!cancelled) setLocResults([]);
        })
        .finally(() => {
          if (!cancelled) setLocSearching(false);
        });
    }, 300);

    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [locQuery, userCity]);

  // Map lat/lng delta around user onto 400x240 radar canvas
  const nodes = useMemo(() => {
    const scale = 1150;
    return restaurants.slice(0, 18).map((r, idx) => {
      const dLat = (r.lat ?? userLat + Math.sin(idx) * 0.04) - userLat;
      const dLng = (r.lng ?? userLng + Math.cos(idx) * 0.04) - userLng;
      const x = Math.max(26, Math.min(374, 200 + dLng * scale));
      const y = Math.max(24, Math.min(216, 120 - dLat * scale));
      return { r, x, y };
    });
  }, [restaurants, userLat, userLng]);

  const activeNode = useMemo(() => {
    if (activeOrder) {
      const match = nodes.find((n) => n.r.id === activeOrder.restaurant_id);
      if (match) return match;
      return { r: null, x: 96, y: 66 };
    }
    if (selectedRestaurant) {
      return nodes.find((n) => n.r.id === selectedRestaurant.id) ?? null;
    }
    return null;
  }, [activeOrder, selectedRestaurant, nodes]);

  const routedRestaurant = useMemo(() => {
    if (activeOrder) {
      return restaurants.find((r) => r.id === activeOrder.restaurant_id) ?? selectedRestaurant;
    }
    return selectedRestaurant;
  }, [activeOrder, restaurants, selectedRestaurant]);

  useEffect(() => {
    if (
      !routedRestaurant ||
      typeof routedRestaurant.lat !== 'number' ||
      typeof routedRestaurant.lng !== 'number'
    ) {
      setRoute(null);
      return;
    }
    let cancelled = false;
    api
      .getDeliveryRoute(routedRestaurant.lat, routedRestaurant.lng, userLat, userLng)
      .then((r) => {
        if (!cancelled) setRoute(r);
      })
      .catch(() => {
        if (!cancelled) setRoute(null);
      });
    return () => {
      cancelled = true;
    };
  }, [routedRestaurant, userLat, userLng]);

  const courierPos = useMemo(() => {
    if (!activeOrder || !activeNode) return null;
    const t = STATUS_PROGRESS[activeOrder.status] ?? 0;
    const x = activeNode.x + (200 - activeNode.x) * t;
    const y = activeNode.y + (120 - activeNode.y) * t;
    return { x, y, t };
  }, [activeOrder, activeNode]);

  const etaCountdown = useMemo(() => {
    if (!activeOrder) return null;
    if (activeOrder.status === 'DELIVERED') return '00:00';
    if (activeOrder.status === 'CANCELLED') return '--:--';
    const createdMs = new Date(activeOrder.created_at).getTime();
    const targetMs = createdMs + activeOrder.delivery_eta_minutes * 60 * 1000;
    const secs = Math.max(0, Math.round((targetMs - nowMs) / 1000));
    return formatCountdown(secs);
  }, [activeOrder, nowMs]);

  async function applyGpsCoordinates(lat: number, lng: number) {
    if (!onUpdateLocation) return;
    setLocationNotice('Resolving delivery location...');
    try {
      const rev = await api.reverseGeocode(lat, lng);
      if (!rev.in_service_zone) {
        setOutOfZoneGps(rev);
        setLocationNotice(
          `GPS resolved ${rev.short_label} (${rev.distance_to_hub_km} km outside ${rev.nearest_service_city} hub).`,
        );
        return;
      }
      setOutOfZoneGps(null);
      await onUpdateLocation({
        address: rev.address,
        city: rev.nearest_service_city,
        lat: rev.lat,
        lng: rev.lng,
        sourceLabel: rev.source,
      });
      setLocationNotice(`Pinned via GPS: ${rev.short_label} · ${rev.nearest_service_city}`);
    } catch (err) {
      setLocationNotice(err instanceof Error ? err.message : 'Failed to resolve location');
    }
  }

  function handleUseGps() {
    if (!('geolocation' in navigator)) {
      setLocationNotice('Geolocation is not supported in this browser.');
      return;
    }
    setGpsLoading(true);
    setLocationNotice('Requesting browser GPS permission...');
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        void applyGpsCoordinates(pos.coords.latitude, pos.coords.longitude).finally(() =>
          setGpsLoading(false),
        );
      },
      (err) => {
        setGpsLoading(false);
        setLocationNotice(
          err.code === err.PERMISSION_DENIED
            ? 'GPS permission denied — search a street or choose a quick hub below.'
            : `GPS unavailable (${err.message}).`,
        );
      },
      { enableHighAccuracy: true, timeout: 8000, maximumAge: 30000 },
    );
  }

  async function handleSelectSuggestion(loc: LocationSuggestion) {
    setShowDropdown(false);
    setLocQuery(loc.label);
    setOutOfZoneGps(null);
    if (!onUpdateLocation) return;
    await onUpdateLocation({
      address: loc.address,
      city: loc.nearest_service_city,
      lat: loc.lat,
      lng: loc.lng,
      sourceLabel: loc.source,
    });
    setLocationNotice(`Delivery pin set to ${loc.label}, ${loc.nearest_service_city}`);
  }

  const openCount = restaurants.filter((r) => r.is_open).length;
  const sanitizedCount = restaurants.filter((r) => r.injection_sanitized).length;

  return (
    <section
      aria-label="Live City Delivery Radar and Location Service"
      className="rounded-2xl border border-[#2A2620] bg-[#161411] p-3.5 shadow-lg space-y-2.5"
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <span className="inline-flex h-2 w-2 rounded-full bg-emerald-400" aria-hidden="true" />
          <Radio className="h-4 w-4 text-[#FF6B2B]" />
          <h2 className="text-xs font-bold uppercase tracking-wider text-[#F6F2EB]">
            {activeOrder
              ? `Live Dispatch · ${activeOrder.restaurant_name}`
              : `Live Kitchen Radar · ${userCity}`}
          </h2>
        </div>

        <div className="flex items-center gap-2 text-[11px] font-mono">
          {activeOrder ? (
            <span className="inline-flex items-center gap-1.5 rounded-full bg-[#FF6B2B]/15 border border-[#FF6B2B]/40 px-2.5 py-0.5 text-[#FF8A54] font-bold tabular-nums">
              <Bike className="h-3.5 w-3.5" />
              ETA {etaCountdown}
            </span>
          ) : (
            <>
              <span className="rounded-full bg-emerald-500/10 border border-emerald-500/30 px-2 py-0.5 text-emerald-300">
                {openCount}/{restaurants.length} Open
              </span>
              {sanitizedCount > 0 && (
                <span className="hidden sm:inline-flex items-center gap-1 rounded-full bg-amber-500/10 border border-amber-500/30 px-2 py-0.5 text-amber-300">
                  <ShieldAlert className="h-3 w-3" /> {sanitizedCount} Shielded
                </span>
              )}
            </>
          )}
          <button
            type="button"
            onClick={() => setMotionEnabled((m) => !m)}
            aria-label={motionEnabled ? 'Pause radar animation' : 'Resume radar animation'}
            className="inline-flex items-center gap-1 rounded-lg border border-[#2A2620] bg-[#1F1C18] px-2 py-0.5 text-[10px] text-stone-300 hover:border-[#FF6B2B]"
          >
            {motionEnabled ? <Pause className="h-2.5 w-2.5" /> : <Play className="h-2.5 w-2.5" />}
            {motionEnabled ? 'Pause' : 'Play'}
          </button>
        </div>
      </div>

      {/* ADDRESS SEARCH + GPS LOCATION BAR */}
      {onUpdateLocation && (
        <div className="space-y-2">
          <div className="relative flex flex-wrap items-center gap-2">
            <div className="relative flex-1 min-w-[200px]">
              <div className="flex items-center gap-2 rounded-xl border border-[#2A2620] bg-[#0E0D0B] px-2.5 py-1.5">
                <Search className="h-3.5 w-3.5 text-stone-500 shrink-0" />
                <input
                  type="search"
                  role="combobox"
                  aria-expanded={showDropdown && locResults.length > 0}
                  aria-controls={searchListId}
                  aria-label="Search street, landmark, or neighborhood"
                  autoComplete="street-address"
                  value={locQuery}
                  onChange={(e) => setLocQuery(e.target.value)}
                  onFocus={() => {
                    if (locResults.length > 0) setShowDropdown(true);
                  }}
                  placeholder={`Set delivery area in ${userCity} (e.g. Indiranagar, BKC)...`}
                  className="w-full bg-transparent text-xs text-[#F6F2EB] outline-none placeholder:text-stone-500"
                />
                {locSearching && <Loader2 className="h-3.5 w-3.5 animate-spin text-[#FF6B2B]" />}
                {locQuery && (
                  <button
                    type="button"
                    aria-label="Clear location search"
                    onClick={() => {
                      setLocQuery('');
                      setLocResults([]);
                      setShowDropdown(false);
                    }}
                    className="text-stone-500 hover:text-white"
                  >
                    <X className="h-3 w-3" />
                  </button>
                )}
              </div>

              {showDropdown && locResults.length > 0 && (
                <ul
                  id={searchListId}
                  role="listbox"
                  aria-label="Matching delivery locations"
                  className="absolute left-0 right-0 top-full z-40 mt-1 max-h-52 overflow-y-auto rounded-xl border border-[#2A2620] bg-[#161411] p-1 shadow-2xl text-xs"
                >
                  {locResults.map((item) => (
                    <li key={item.id} role="option" aria-selected={false}>
                      <button
                        type="button"
                        onClick={() => void handleSelectSuggestion(item)}
                        className="flex w-full items-start justify-between gap-2 rounded-lg px-2.5 py-2 text-left hover:bg-[#23201B]"
                      >
                        <div className="min-w-0">
                          <div className="font-semibold text-[#F6F2EB] truncate">{item.label}</div>
                          <div className="text-[10px] text-stone-400 truncate">{item.address}</div>
                        </div>
                        <span className="shrink-0 rounded bg-[#0E0D0B] px-1.5 py-0.5 text-[10px] font-mono text-emerald-300">
                          {item.nearest_service_city}
                        </span>
                      </button>
                    </li>
                  ))}
                </ul>
              )}
            </div>

            <button
              type="button"
              onClick={handleUseGps}
              disabled={gpsLoading}
              title="Only reads browser GPS on click to pin your delivery address and compute real ETAs"
              className="inline-flex items-center gap-1.5 rounded-xl border border-sky-500/40 bg-sky-500/15 px-2.5 py-1.5 text-xs font-bold text-sky-300 hover:bg-sky-500 hover:text-stone-950 transition disabled:opacity-50"
            >
              {gpsLoading ? (
                <Loader2 className="h-3.5 w-3.5 animate-spin" />
              ) : (
                <Crosshair className="h-3.5 w-3.5" />
              )}
              Locate Me
            </button>
          </div>

          {hubs.length > 0 && (
            <div className="flex items-center gap-1.5 overflow-x-auto pb-0.5 text-[11px]">
              <span className="shrink-0 font-mono text-[10px] uppercase text-stone-500">
                Quick Pins:
              </span>
              {hubs.map((h) => (
                <button
                  key={h.id}
                  type="button"
                  onClick={() => void handleSelectSuggestion(h)}
                  className="shrink-0 rounded-full border border-[#2A2620] bg-[#0E0D0B] px-2.5 py-0.5 text-[10px] font-semibold text-stone-300 hover:border-[#FF6B2B] hover:text-white transition"
                >
                  {h.label}
                </button>
              ))}
            </div>
          )}

          {outOfZoneGps && (
            <div
              role="status"
              className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-amber-500/40 bg-amber-950/25 px-3 py-2 text-[11px] text-amber-200"
            >
              <span>
                GPS resolved <strong>{outOfZoneGps.short_label}</strong> (
                {outOfZoneGps.distance_to_hub_km} km outside {outOfZoneGps.nearest_service_city}{' '}
                hub).
              </span>
              <div className="flex items-center gap-1.5 shrink-0">
                <button
                  type="button"
                  onClick={async () => {
                    const res = await api.getLocationHubs(outOfZoneGps.nearest_service_city);
                    if (res.hubs[0]) await handleSelectSuggestion(res.hubs[0]);
                    setOutOfZoneGps(null);
                  }}
                  className="rounded-lg bg-[#FF6B2B] px-2.5 py-1 text-[10px] font-bold text-white"
                >
                  Snap to {outOfZoneGps.nearest_service_city}
                </button>
                <button
                  type="button"
                  onClick={async () => {
                    await onUpdateLocation({
                      address: outOfZoneGps.address,
                      city: outOfZoneGps.nearest_service_city,
                      lat: outOfZoneGps.lat,
                      lng: outOfZoneGps.lng,
                      sourceLabel: 'gps-custom',
                    });
                    setOutOfZoneGps(null);
                  }}
                  className="rounded-lg border border-amber-500/40 px-2 py-1 text-[10px] font-semibold text-amber-200"
                >
                  Keep Exact GPS
                </button>
              </div>
            </div>
          )}
        </div>
      )}

      <div className="relative overflow-hidden rounded-xl border border-[#2A2620] bg-[#0B0A08]">
        <svg
          viewBox="0 0 400 240"
          role="img"
          aria-label={`Live spatial radar centered on ${user?.city ?? 'your address'}`}
          className="w-full h-48 sm:h-52 block"
        >
          <defs>
            <radialGradient id="radarGlow" cx="50%" cy="50%" r="50%">
              <stop offset="0%" stopColor="#FF6B2B" stopOpacity="0.14" />
              <stop offset="70%" stopColor="#10B981" stopOpacity="0.04" />
              <stop offset="100%" stopColor="#0B0A08" stopOpacity="0" />
            </radialGradient>
            <linearGradient id="sweepGrad" x1="0%" y1="0%" x2="100%" y2="0%">
              <stop offset="0%" stopColor="#FF6B2B" stopOpacity="0.28" />
              <stop offset="100%" stopColor="#FF6B2B" stopOpacity="0" />
            </linearGradient>
          </defs>

          <rect width="400" height="240" fill="url(#radarGlow)" />

          {/* Concentric Distance Rings (~1.5km, 3km, 5km) */}
          <circle cx="200" cy="120" r="36" fill="none" stroke="#2A2620" strokeDasharray="3 3" />
          <circle cx="200" cy="120" r="74" fill="none" stroke="#2A2620" strokeDasharray="3 3" />
          <circle cx="200" cy="120" r="112" fill="none" stroke="#221F1A" />
          <line x1="200" y1="8" x2="200" y2="232" stroke="#1E1B17" />
          <line x1="200" y1="120" x2="380" y2="120" stroke="#1E1B17" />

          {/* Subtle Sweep Sector */}
          {!activeOrder && (
            <path
              d="M200,120 L200,12 A108,108 0 0,1 294,66 Z"
              fill="url(#sweepGrad)"
              className={`radar-sweep ${motionEnabled ? 'radar-sweep--active' : ''}`}
            />
          )}

          {/* Active Route Line (Restaurant -> User) */}
          {activeNode && (
            <>
              <line
                x1={activeNode.x}
                y1={activeNode.y}
                x2={200}
                y2={120}
                stroke="#FF6B2B"
                strokeWidth={activeOrder ? 2.5 : 1.5}
                strokeDasharray={activeOrder ? '6 4' : '3 3'}
                opacity={0.85}
              />
              {courierPos && (
                <g transform={`translate(${courierPos.x}, ${courierPos.y})`}>
                  <circle
                    r="11"
                    fill="#FF6B2B"
                    opacity="0.25"
                    className={motionEnabled ? 'pulse-ring--active' : ''}
                  />
                  <circle r="5.5" fill="#FF6B2B" stroke="#FFFFFF" strokeWidth="1.5" />
                  <text
                    x="9"
                    y="3"
                    fill="#F6F2EB"
                    fontSize="8.5"
                    fontFamily="monospace"
                    fontWeight="bold"
                  >
                    COURIER
                  </text>
                </g>
              )}
            </>
          )}

          {/* Kitchen Nodes */}
          {nodes.map(({ r, x, y }) => {
            const isSel = selectedRestaurant?.id === r.id || activeOrder?.restaurant_id === r.id;
            const dotColor = !r.is_open ? '#57534E' : isSel ? '#FF6B2B' : '#10B981';
            return (
              <g
                key={r.id}
                transform={`translate(${x}, ${y})`}
                onClick={() => onSelectRestaurant(r)}
                className="cursor-pointer"
              >
                <title>{`${r.name} (${r.cuisine}) · ${r.is_open ? `${r.min_eta_minutes}m` : 'CLOSED'}`}</title>
                <circle r={isSel ? 10 : 7} fill={dotColor} opacity={0.18} />
                <circle
                  r={isSel ? 4.5 : 3.2}
                  fill={dotColor}
                  stroke={r.injection_sanitized ? '#F59E0B' : '#0B0A08'}
                  strokeWidth="1.2"
                />
                {isSel && (
                  <text
                    x="7"
                    y="-5"
                    fill="#F6F2EB"
                    fontSize="8.5"
                    fontFamily="sans-serif"
                    fontWeight="bold"
                  >
                    {r.name}
                  </text>
                )}
              </g>
            );
          })}

          {/* User Delivery Pin at Center */}
          <g transform="translate(200, 120)">
            <circle
              r="12"
              fill="#38BDF8"
              opacity="0.22"
              className={motionEnabled ? 'pulse-ring--active' : ''}
            />
            <circle r="5" fill="#38BDF8" stroke="#0B0A08" strokeWidth="1.5" />
            <text x="8" y="4" fill="#7DD3FC" fontSize="8.5" fontFamily="monospace" fontWeight="bold">
              YOU
            </text>
          </g>
        </svg>

        <div className="flex flex-wrap items-center justify-between gap-2 border-t border-[#221F1A] bg-[#12100E] px-3 py-1.5 text-[10px] font-mono text-stone-400">
          <div className="flex flex-wrap items-center gap-3">
            <span className="inline-flex items-center gap-1">
              <span className="h-2 w-2 rounded-full bg-emerald-500" /> Open Kitchen
            </span>
            <span className="inline-flex items-center gap-1">
              <span className="h-2 w-2 rounded-full bg-stone-500" /> Closed
            </span>
            <span className="inline-flex items-center gap-1">
              <span className="h-2 w-2 rounded-full bg-amber-400" /> Shielded
            </span>
            <span className="inline-flex items-center gap-1">
              <span className="h-2 w-2 rounded-full bg-sky-400" /> Your Pin
            </span>
            {route && (
              <span className="inline-flex items-center gap-1 text-[#FF8A54] font-bold">
                <Sparkles className="h-2.5 w-2.5" />
                {route.distance_km} km road · ~{route.travel_minutes}m
              </span>
            )}
          </div>
          <span className="tabular-nums">
            {userLat.toFixed(4)}°N, {userLng.toFixed(4)}°E
          </span>
        </div>
      </div>

      {locationNotice && (
        <div
          aria-live="polite"
          className="flex items-center justify-between text-[11px] font-mono text-sky-300 px-0.5"
        >
          <span className="truncate">{locationNotice}</span>
          <span className="text-[10px] text-stone-500 shrink-0 ml-2">
            GPS runs only when requested
          </span>
        </div>
      )}
    </section>
  );
}
