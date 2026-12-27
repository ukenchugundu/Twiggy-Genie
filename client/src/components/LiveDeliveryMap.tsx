import { useEffect, useId, useMemo, useRef, useState } from 'react';
import L from 'leaflet';
import {
  Bike,
  Crosshair,
  Loader2,
  MapPin,
  Navigation,
  Radar,
  Search,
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
import { LiveDeliveryRadar } from './LiveDeliveryRadar';

const STATUS_PROGRESS: Record<OrderStatus, number> = {
  PLACED: 0.14,
  ACCEPTED: 0.36,
  PREPARING: 0.58,
  OUT_FOR_DELIVERY: 0.84,
  DELIVERED: 1.0,
  CANCELLED: 0,
};

function formatCountdown(secondsLeft: number): string {
  const s = Math.max(0, Math.floor(secondsLeft));
  const m = Math.floor(s / 60);
  const rem = s % 60;
  return `${String(m).padStart(2, '0')}:${String(rem).padStart(2, '0')}`;
}

function interpolateAlongPath(waypoints: Array<[number, number]>, t: number): [number, number] {
  if (waypoints.length === 0) return [12.96801, 77.5871];
  if (waypoints.length === 1 || t <= 0) return waypoints[0];
  if (t >= 1) return waypoints[waypoints.length - 1];
  const scaled = t * (waypoints.length - 1);
  const idx = Math.floor(scaled);
  const frac = scaled - idx;
  const a = waypoints[idx];
  const b = waypoints[Math.min(idx + 1, waypoints.length - 1)];
  return [a[0] + (b[0] - a[0]) * frac, a[1] + (b[1] - a[1]) * frac];
}

function makeKitchenPopupDom(
  r: RestaurantItem,
  isSelected: boolean,
  onInspect: (rest: RestaurantItem) => void,
): HTMLElement {
  const wrap = document.createElement('div');
  wrap.className = 'space-y-1 text-xs min-w-[160px]';

  const title = document.createElement('div');
  title.className = 'font-bold text-[#F6F2EB]';
  title.textContent = r.name;
  wrap.appendChild(title);

  const meta = document.createElement('div');
  meta.className = 'text-[11px] text-stone-300';
  meta.textContent = `${r.cuisine} · ${r.distance_km} km · ${
    r.is_open ? `~${r.min_eta_minutes}m ETA` : 'CLOSED'
  }`;
  wrap.appendChild(meta);

  const btn = document.createElement('button');
  btn.type = 'button';
  btn.className =
    'mt-1 w-full rounded-lg bg-[#FF6B2B] px-2 py-1 text-[11px] font-bold text-white hover:bg-[#e85d22]';
  btn.textContent = isSelected ? 'Viewing Menu' : 'Open Menu & Route';
  btn.addEventListener('click', () => onInspect(r));
  wrap.appendChild(btn);

  return wrap;
}

function makeUserPopupDom(label: string, lat: number, lng: number): HTMLElement {
  const wrap = document.createElement('div');
  wrap.className = 'space-y-0.5 text-xs';

  const title = document.createElement('div');
  title.className = 'font-bold text-sky-300';
  title.textContent = 'Delivery Drop-off Pin';
  wrap.appendChild(title);

  const addr = document.createElement('div');
  addr.className = 'text-[11px] text-stone-200 max-w-[200px]';
  addr.textContent = label;
  wrap.appendChild(addr);

  const coords = document.createElement('div');
  coords.className = 'text-[10px] font-mono text-stone-400';
  coords.textContent = `${lat.toFixed(5)}°N, ${lng.toFixed(5)}°E · Drag pin to adjust`;
  wrap.appendChild(coords);

  return wrap;
}

function StreetMapCanvas({
  userLat,
  userLng,
  userAddress,
  restaurants,
  selectedRestaurant,
  activeOrder,
  route,
  pinDropMode,
  onPinMove,
  onSelectRestaurant,
}: {
  userLat: number;
  userLng: number;
  userAddress: string;
  restaurants: RestaurantItem[];
  selectedRestaurant: RestaurantItem | null;
  activeOrder: Order | null;
  route: DeliveryRouteResult | null;
  pinDropMode: boolean;
  onPinMove: (lat: number, lng: number) => void;
  onSelectRestaurant: (r: RestaurantItem) => void;
}) {
  const containerRef = useRef<HTMLDivElement>(null);
  const mapRef = useRef<L.Map | null>(null);
  const layersRef = useRef<L.LayerGroup | null>(null);
  const onPinMoveRef = useRef(onPinMove);
  const onSelectRestRef = useRef(onSelectRestaurant);
  const pinDropModeRef = useRef(pinDropMode);
  const lastViewKeyRef = useRef('');

  useEffect(() => {
    onPinMoveRef.current = onPinMove;
  }, [onPinMove]);

  useEffect(() => {
    onSelectRestRef.current = onSelectRestaurant;
  }, [onSelectRestaurant]);

  useEffect(() => {
    pinDropModeRef.current = pinDropMode;
    if (containerRef.current) {
      containerRef.current.style.cursor = pinDropMode ? 'crosshair' : '';
    }
  }, [pinDropMode]);

  // Mount Leaflet map instance cleanly
  useEffect(() => {
    const el = containerRef.current;
    if (!el) return;

    const map = L.map(el, {
      center: [userLat, userLng],
      zoom: 13,
      zoomControl: true,
      attributionControl: true,
    });

    const darkTiles = L.tileLayer(
      'https://{s}.basemaps.cartocdn.com/dark_all/{z}/{x}/{y}{r}.png',
      {
        maxZoom: 19,
        subdomains: 'abcd',
        attribution: '&copy; OpenStreetMap &copy; CARTO',
      },
    );

    let tileErrors = 0;
    darkTiles.on('tileerror', () => {
      tileErrors += 1;
      if (tileErrors === 4) {
        map.removeLayer(darkTiles);
        L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', {
          maxZoom: 19,
          attribution: '&copy; OpenStreetMap contributors',
        }).addTo(map);
      }
    });
    darkTiles.addTo(map);

    const group = L.layerGroup().addTo(map);

    map.on('click', (ev: L.LeafletMouseEvent) => {
      if (pinDropModeRef.current) {
        onPinMoveRef.current(ev.latlng.lat, ev.latlng.lng);
      }
    });

    mapRef.current = map;
    layersRef.current = group;

    const resizeTimer = setTimeout(() => map.invalidateSize(), 120);

    return () => {
      clearTimeout(resizeTimer);
      map.remove();
      mapRef.current = null;
      layersRef.current = null;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Re-sync markers, route polyline, and animated courier position
  useEffect(() => {
    const map = mapRef.current;
    const group = layersRef.current;
    if (!map || !group) return;

    group.clearLayers();

    // Service radius guide circle around user (~3 km)
    L.circle([userLat, userLng], {
      radius: 3000,
      color: '#38BDF8',
      weight: 1,
      opacity: 0.28,
      fillColor: '#38BDF8',
      fillOpacity: 0.04,
      dashArray: '4 6',
      interactive: false,
    }).addTo(group);

    // Draw street route polyline if available
    if (route && route.waypoints.length >= 2) {
      L.polyline(route.waypoints, {
        color: '#FF6B2B',
        weight: activeOrder ? 4 : 3,
        opacity: 0.9,
        dashArray: activeOrder ? undefined : '6 6',
      }).addTo(group);

      // Animated Courier marker along the road polyline during active order
      if (activeOrder) {
        const progress = STATUS_PROGRESS[activeOrder.status] ?? 0.14;
        const [cLat, cLng] = interpolateAlongPath(route.waypoints, progress);
        const courierIcon = L.divIcon({
          className: '',
          iconSize: [28, 28],
          iconAnchor: [14, 14],
          html: `<div style="width:28px;height:28px;border-radius:9999px;background:#FF6B2B;border:2px solid #fff;display:flex;align-items:center;justify-content:center;box-shadow:0 0 14px rgba(255,107,43,0.9);font-size:13px;">🛵</div>`,
        });
        const cm = L.marker([cLat, cLng], { icon: courierIcon, zIndexOffset: 900 }).addTo(group);
        cm.bindTooltip(`Courier · ${activeOrder.status}`, {
          direction: 'top',
          offset: [0, -12],
        });
      }
    }

    // Kitchen Markers
    for (const r of restaurants.slice(0, 24)) {
      if (typeof r.lat !== 'number' || typeof r.lng !== 'number') continue;
      const isSelected = selectedRestaurant?.id === r.id || activeOrder?.restaurant_id === r.id;
      const fill = !r.is_open ? '#57534E' : isSelected ? '#FF6B2B' : '#10B981';
      const ring = r.injection_sanitized ? '#F59E0B' : '#0B0A08';
      const size = isSelected ? 18 : 13;

      const kIcon = L.divIcon({
        className: '',
        iconSize: [size, size],
        iconAnchor: [size / 2, size / 2],
        html: `<div style="width:${size}px;height:${size}px;border-radius:9999px;background:${fill};border:2px solid ${ring};box-shadow:0 0 ${
          isSelected ? '14px rgba(255,107,43,0.9)' : '6px rgba(0,0,0,0.7)'
        };cursor:pointer;"></div>`,
      });

      const marker = L.marker([r.lat, r.lng], {
        icon: kIcon,
        zIndexOffset: isSelected ? 700 : 300,
      }).addTo(group);

      marker.bindTooltip(`${r.name} · ${r.is_open ? `${r.min_eta_minutes}m` : 'CLOSED'}`, {
        direction: 'top',
        offset: [0, -6],
      });
      marker.bindPopup(() =>
        makeKitchenPopupDom(r, isSelected, (rest) => onSelectRestRef.current(rest)),
      );
      marker.on('click', () => {
        onSelectRestRef.current(r);
      });
    }

    // Draggable User Delivery Pin
    const userIcon = L.divIcon({
      className: '',
      iconSize: [22, 22],
      iconAnchor: [11, 11],
      html: `<div style="width:22px;height:22px;border-radius:9999px;background:#38BDF8;border:2.5px solid #0B0A08;box-shadow:0 0 16px rgba(56,189,248,0.95);cursor:grab;"></div>`,
    });

    const userMarker = L.marker([userLat, userLng], {
      icon: userIcon,
      draggable: true,
      zIndexOffset: 1000,
    }).addTo(group);

    userMarker.bindTooltip('YOU (Drag pin to move)', { direction: 'bottom', offset: [0, 10] });
    userMarker.bindPopup(() => makeUserPopupDom(userAddress, userLat, userLng));
    userMarker.on('dragend', () => {
      const pos = userMarker.getLatLng();
      onPinMoveRef.current(pos.lat, pos.lng);
    });

    // Fit bounds intelligently when user coords, activeOrder, or selectedRestaurant changes
    const targetRest = activeOrder
      ? restaurants.find((r) => r.id === activeOrder.restaurant_id)
      : selectedRestaurant;
    const viewKey = `${userLat.toFixed(4)},${userLng.toFixed(4)}|${targetRest?.id ?? 'none'}`;
    if (lastViewKeyRef.current !== viewKey) {
      lastViewKeyRef.current = viewKey;
      if (targetRest && typeof targetRest.lat === 'number' && typeof targetRest.lng === 'number') {
        const bounds = L.latLngBounds([
          [userLat, userLng],
          [targetRest.lat, targetRest.lng],
        ]);
        map.fitBounds(bounds.pad(0.28), { maxZoom: 15, animate: true });
      } else {
        map.setView([userLat, userLng], 13, { animate: true });
      }
    }
  }, [userLat, userLng, userAddress, restaurants, selectedRestaurant, activeOrder, route]);

  return (
    <div className="relative">
      <div
        ref={containerRef}
        aria-label={`Interactive delivery map centered near ${userAddress}`}
        className="w-full h-64 sm:h-72 z-0"
      />
      {pinDropMode && (
        <div className="pointer-events-none absolute top-2.5 left-1/2 -translate-x-1/2 z-[500] rounded-full bg-[#FF6B2B] px-3 py-1 text-[11px] font-bold text-white shadow-lg">
          Click anywhere on the map to drop your delivery pin
        </div>
      )}
    </div>
  );
}

export function LiveDeliveryMap({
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
  onUpdateLocation: (loc: {
    address: string;
    city: string;
    lat: number;
    lng: number;
    sourceLabel?: string;
  }) => Promise<void>;
}) {
  const searchListId = useId();
  const [viewMode, setViewMode] = useState<'map' | 'radar'>('map');
  const [pinDropMode, setPinDropMode] = useState(false);

  const [locQuery, setLocQuery] = useState('');
  const [locResults, setLocResults] = useState<LocationSuggestion[]>([]);
  const [locSearching, setLocSearching] = useState(false);
  const [showDropdown, setShowDropdown] = useState(false);

  const [hubs, setHubs] = useState<LocationSuggestion[]>([]);
  const [gpsLoading, setGpsLoading] = useState(false);
  const [locationNotice, setLocationNotice] = useState('');
  const [outOfZoneGps, setOutOfZoneGps] = useState<ReverseGeocodeResult | null>(null);

  const [route, setRoute] = useState<DeliveryRouteResult | null>(null);
  const [nowMs, setNowMs] = useState(() => Date.now());

  const userLat = user?.lat ?? 12.96801;
  const userLng = user?.lng ?? 77.5871;
  const userCity = user?.city ?? 'Bengaluru';

  // Live 1s countdown clock for active order
  useEffect(() => {
    const id = setInterval(() => setNowMs(Date.now()), 1000);
    return () => clearInterval(id);
  }, []);

  // Load curated city neighborhoods for quick 1-click relocation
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

  // Debounced geocoding search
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

  // Fetch road route when activeOrder or selectedRestaurant changes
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

  async function applyCoordinates(lat: number, lng: number, explicitLabel?: string) {
    setLocationNotice('Resolving street address...');
    try {
      const rev = await api.reverseGeocode(lat, lng);
      if (!rev.in_service_zone) {
        setOutOfZoneGps(rev);
        setLocationNotice(
          `Detected ${rev.short_label} (${rev.distance_to_hub_km} km outside ${rev.nearest_service_city} hub).`,
        );
        return;
      }
      setOutOfZoneGps(null);
      await onUpdateLocation({
        address: rev.address,
        city: rev.nearest_service_city,
        lat: rev.lat,
        lng: rev.lng,
        sourceLabel: explicitLabel ?? rev.source,
      });
      setLocationNotice(`Pinned: ${rev.short_label} · ${rev.nearest_service_city}`);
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
        void applyCoordinates(pos.coords.latitude, pos.coords.longitude, 'browser-gps').finally(
          () => setGpsLoading(false),
        );
      },
      (err) => {
        setGpsLoading(false);
        setLocationNotice(
          err.code === err.PERMISSION_DENIED
            ? 'GPS permission denied — search an area or drag the map pin instead.'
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
    await onUpdateLocation({
      address: loc.address,
      city: loc.nearest_service_city,
      lat: loc.lat,
      lng: loc.lng,
      sourceLabel: loc.source,
    });
    setLocationNotice(`Delivery pin set to ${loc.label}, ${loc.nearest_service_city}`);
  }

  const etaCountdown = useMemo(() => {
    if (!activeOrder) return null;
    if (activeOrder.status === 'DELIVERED') return '00:00';
    if (activeOrder.status === 'CANCELLED') return '--:--';
    const createdMs = new Date(activeOrder.created_at).getTime();
    const targetMs = createdMs + activeOrder.delivery_eta_minutes * 60 * 1000;
    const secs = Math.max(0, Math.round((targetMs - nowMs) / 1000));
    return formatCountdown(secs);
  }, [activeOrder, nowMs]);

  return (
    <section
      aria-label="Map and Location Service"
      className="rounded-2xl border border-[#2A2620] bg-[#161411] p-3.5 shadow-lg space-y-2.5"
    >
      {/* HEADER */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2 min-w-0">
          <Navigation className="h-4 w-4 text-[#FF6B2B] shrink-0" />
          <h2 className="text-xs font-bold uppercase tracking-wider text-[#F6F2EB] truncate">
            {activeOrder
              ? `Live Dispatch Map · ${activeOrder.restaurant_name}`
              : `Map & Location · ${userCity}`}
          </h2>
        </div>

        <div className="flex items-center gap-1.5 text-[11px] font-mono">
          {activeOrder && (
            <span className="inline-flex items-center gap-1 rounded-full bg-[#FF6B2B]/15 border border-[#FF6B2B]/40 px-2.5 py-0.5 text-[#FF8A54] font-bold tabular-nums">
              <Bike className="h-3.5 w-3.5" />
              ETA {etaCountdown}
            </span>
          )}
          <div className="inline-flex rounded-xl border border-[#2A2620] bg-[#0E0D0B] p-0.5">
            <button
              type="button"
              onClick={() => setViewMode('map')}
              aria-pressed={viewMode === 'map'}
              className={`inline-flex items-center gap-1 rounded-lg px-2 py-0.5 text-[10px] font-bold transition ${
                viewMode === 'map'
                  ? 'bg-[#FF6B2B] text-white'
                  : 'text-stone-400 hover:text-stone-200'
              }`}
            >
              <MapPin className="h-3 w-3" /> Street Map
            </button>
            <button
              type="button"
              onClick={() => setViewMode('radar')}
              aria-pressed={viewMode === 'radar'}
              className={`inline-flex items-center gap-1 rounded-lg px-2 py-0.5 text-[10px] font-bold transition ${
                viewMode === 'radar'
                  ? 'bg-[#FF6B2B] text-white'
                  : 'text-stone-400 hover:text-stone-200'
              }`}
            >
              <Radar className="h-3 w-3" /> Radar
            </button>
          </div>
        </div>
      </div>

      {/* ADDRESS SEARCH + GPS + PIN DROP */}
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
              placeholder={`Search street or area in ${userCity}...`}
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
              className="absolute left-0 right-0 top-full z-[600] mt-1 max-h-52 overflow-y-auto rounded-xl border border-[#2A2620] bg-[#161411] p-1 shadow-2xl text-xs"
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

        {viewMode === 'map' && (
          <button
            type="button"
            onClick={() => setPinDropMode((v) => !v)}
            aria-pressed={pinDropMode}
            className={`inline-flex items-center gap-1 rounded-xl border px-2.5 py-1.5 text-xs font-bold transition ${
              pinDropMode
                ? 'border-[#FF6B2B] bg-[#FF6B2B] text-white'
                : 'border-[#2A2620] bg-[#0E0D0B] text-stone-300 hover:border-[#FF6B2B]'
            }`}
          >
            <MapPin className="h-3.5 w-3.5" />
            {pinDropMode ? 'Click Map...' : 'Drop Pin'}
          </button>
        )}
      </div>

      {/* CURATED CITY NEIGHBORHOOD CHIPS */}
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

      {/* OUT-OF-ZONE GPS NOTICE */}
      {outOfZoneGps && (
        <div
          role="status"
          className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-amber-500/40 bg-amber-950/25 px-3 py-2 text-[11px] text-amber-200"
        >
          <span>
            GPS resolved <strong>{outOfZoneGps.short_label}</strong> (
            {outOfZoneGps.distance_to_hub_km} km outside {outOfZoneGps.nearest_service_city} hub).
            Kitchens operate inside Twiggy&apos;s 6 city hubs.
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

      {/* VIEWPORT: LIVE LEAFLET STREET MAP OR DISPATCH RADAR */}
      {viewMode === 'map' ? (
        <div className="overflow-hidden rounded-xl border border-[#2A2620] bg-[#0B0A08]">
          <StreetMapCanvas
            userLat={userLat}
            userLng={userLng}
            userAddress={user?.address ?? `${userCity} Center`}
            restaurants={restaurants}
            selectedRestaurant={selectedRestaurant}
            activeOrder={activeOrder}
            route={route}
            pinDropMode={pinDropMode}
            onPinMove={(lat, lng) => {
              setPinDropMode(false);
              void applyCoordinates(lat, lng, 'map-pin-drop');
            }}
            onSelectRestaurant={onSelectRestaurant}
          />
          <div className="flex flex-wrap items-center justify-between gap-2 border-t border-[#221F1A] bg-[#12100E] px-3 py-1.5 text-[10px] font-mono text-stone-400">
            <div className="flex flex-wrap items-center gap-3">
              <span className="inline-flex items-center gap-1">
                <span className="h-2 w-2 rounded-full bg-sky-400" /> YOU (Draggable)
              </span>
              <span className="inline-flex items-center gap-1">
                <span className="h-2 w-2 rounded-full bg-emerald-500" /> Open
              </span>
              <span className="inline-flex items-center gap-1">
                <span className="h-2 w-2 rounded-full bg-[#FF6B2B]" /> Route
              </span>
              {route && (
                <span className="inline-flex items-center gap-1 text-[#FF8A54] font-bold">
                  <Sparkles className="h-2.5 w-2.5" />
                  {route.distance_km} km road · ~{route.travel_minutes}m ({route.source})
                </span>
              )}
            </div>
            <span className="tabular-nums text-stone-300">
              {userLat.toFixed(4)}°N, {userLng.toFixed(4)}°E
            </span>
          </div>
        </div>
      ) : (
        <LiveDeliveryRadar
          user={user}
          restaurants={restaurants}
          selectedRestaurant={selectedRestaurant}
          activeOrder={activeOrder}
          onSelectRestaurant={onSelectRestaurant}
        />
      )}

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
