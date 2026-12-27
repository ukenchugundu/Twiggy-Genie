import {
  CITY_NEIGHBORHOODS,
  SUPPORTED_CITIES,
  calculateTravelMinutes,
  haversineKm,
  resolveCityInfo,
} from '../utils/geo.js';

export interface NearestServiceCityInfo {
  city: string;
  distance_to_center_km: number;
  in_service_zone: boolean;
}

export interface LocationSuggestion {
  id: string;
  label: string;
  address: string;
  city: string;
  nearest_service_city: string;
  in_service_zone: boolean;
  distance_to_hub_km: number;
  lat: number;
  lng: number;
  source: 'nominatim-live' | 'city-hub-curated';
}

export interface ReverseGeocodeResult {
  address: string;
  short_label: string;
  detected_city: string;
  nearest_service_city: string;
  in_service_zone: boolean;
  distance_to_hub_km: number;
  lat: number;
  lng: number;
  source: 'nominatim-live' | 'fallback';
}

export interface DeliveryRouteResult {
  distance_km: number;
  travel_minutes: number;
  waypoints: Array<[number, number]>;
  source: 'osrm-live' | 'direct-fallback';
}

const SERVICE_ZONE_RADIUS_KM = 45;
const CACHE_TTL_MS = 15 * 60 * 1000;
const USER_AGENT = 'TwiggyGenie/1.0 (+https://github.com/ukenchugundu/Twiggy-Genie)';

const searchCache = new Map<string, { expiresAt: number; data: LocationSuggestion[] }>();
const reverseCache = new Map<string, { expiresAt: number; data: ReverseGeocodeResult }>();
const routeCache = new Map<string, { expiresAt: number; data: DeliveryRouteResult }>();

export function nearestServiceCity(lat: number, lng: number): NearestServiceCityInfo {
  let bestCity = 'Bengaluru';
  let bestDist = Infinity;
  for (const cityName of SUPPORTED_CITIES) {
    const c = resolveCityInfo(cityName);
    const d = haversineKm(lat, lng, c.lat, c.lng);
    if (d < bestDist) {
      bestDist = d;
      bestCity = c.city;
    }
  }
  return {
    city: bestCity,
    distance_to_center_km: Number(bestDist.toFixed(2)),
    in_service_zone: bestDist <= SERVICE_ZONE_RADIUS_KM,
  };
}

export function getCityHubs(city?: string): LocationSuggestion[] {
  const hubs = city
    ? CITY_NEIGHBORHOODS.filter((h) => h.city.toLowerCase() === city.trim().toLowerCase())
    : CITY_NEIGHBORHOODS;
  return hubs.map((h) => {
    const nearest = nearestServiceCity(h.lat, h.lng);
    return {
      id: h.id,
      label: h.label,
      address: h.address,
      city: h.city,
      nearest_service_city: nearest.city,
      in_service_zone: nearest.in_service_zone,
      distance_to_hub_km: nearest.distance_to_center_km,
      lat: h.lat,
      lng: h.lng,
      source: 'city-hub-curated' as const,
    };
  });
}

function formatNominatimShortLabel(
  addr: Record<string, string | undefined> | undefined,
  displayName: string,
): string {
  const primary =
    addr?.neighbourhood ||
    addr?.suburb ||
    addr?.road ||
    addr?.quarter ||
    addr?.city_district ||
    addr?.village ||
    addr?.town ||
    addr?.city;
  if (primary) return primary;
  return displayName.split(',').slice(0, 2).join(', ').trim() || displayName;
}

export async function searchLocations(
  query: string,
  preferredCity?: string,
  limit = 6,
  options?: { skipExternal?: boolean },
): Promise<LocationSuggestion[]> {
  const trimmed = query.trim();
  const qLower = trimmed.toLowerCase();

  // Instant curated neighborhood matches first
  const curatedAll = getCityHubs(preferredCity && !trimmed ? preferredCity : undefined);
  const curatedMatches = curatedAll.filter((h) => {
    if (!qLower) return true;
    return (
      h.label.toLowerCase().includes(qLower) ||
      h.address.toLowerCase().includes(qLower) ||
      h.city.toLowerCase().includes(qLower)
    );
  });

  // Sort preferred city hubs higher
  if (preferredCity) {
    const pref = preferredCity.trim().toLowerCase();
    curatedMatches.sort((a, b) => {
      const aPref = a.city.toLowerCase() === pref ? 0 : 1;
      const bPref = b.city.toLowerCase() === pref ? 0 : 1;
      return aPref - bPref;
    });
  }

  if (options?.skipExternal || trimmed.length < 2) {
    return curatedMatches.slice(0, limit);
  }

  const cacheKey = `${qLower}:${preferredCity?.toLowerCase() ?? ''}:${limit}`;
  const cached = searchCache.get(cacheKey);
  if (cached && cached.expiresAt > Date.now()) {
    return cached.data;
  }

  try {
    const searchQuery = preferredCity ? `${trimmed}, ${preferredCity}, India` : `${trimmed}, India`;
    const url =
      `https://nominatim.openstreetmap.org/search?format=jsonv2&addressdetails=1&countrycodes=in&limit=${limit}` +
      `&q=${encodeURIComponent(searchQuery)}`;

    const res = await fetch(url, {
      headers: { 'User-Agent': USER_AGENT, Accept: 'application/json' },
      signal: AbortSignal.timeout(4500),
    });
    if (!res.ok) throw new Error(`Nominatim HTTP ${res.status}`);

    const raw = (await res.json()) as Array<{
      place_id?: number;
      lat?: string;
      lon?: string;
      display_name?: string;
      name?: string;
      address?: Record<string, string | undefined>;
    }>;

    const live: LocationSuggestion[] = [];
    for (const item of raw) {
      const lat = Number(item.lat);
      const lng = Number(item.lon);
      if (!Number.isFinite(lat) || !Number.isFinite(lng)) continue;
      const nearest = nearestServiceCity(lat, lng);
      const detectedCity =
        item.address?.city ||
        item.address?.town ||
        item.address?.state_district ||
        nearest.city;
      const display = item.display_name || `${lat.toFixed(4)}, ${lng.toFixed(4)}`;
      live.push({
        id: `nom_${item.place_id ?? `${lat.toFixed(4)}_${lng.toFixed(4)}`}`,
        label: item.name || formatNominatimShortLabel(item.address, display),
        address: display,
        city: detectedCity,
        nearest_service_city: nearest.city,
        in_service_zone: nearest.in_service_zone,
        distance_to_hub_km: nearest.distance_to_center_km,
        lat,
        lng,
        source: 'nominatim-live',
      });
    }

    const merged = [...curatedMatches, ...live].slice(0, limit);
    searchCache.set(cacheKey, { expiresAt: Date.now() + CACHE_TTL_MS, data: merged });
    return merged;
  } catch {
    return curatedMatches.slice(0, limit);
  }
}

export async function reverseGeocode(
  lat: number,
  lng: number,
  options?: { skipExternal?: boolean },
): Promise<ReverseGeocodeResult> {
  const nearest = nearestServiceCity(lat, lng);
  const fallbackResult: ReverseGeocodeResult = {
    address: nearest.in_service_zone
      ? `Pinned near ${nearest.city} (${lat.toFixed(4)}°N, ${lng.toFixed(4)}°E)`
      : `Location (${lat.toFixed(4)}°N, ${lng.toFixed(4)}°E) · ${nearest.distance_to_center_km}km from ${nearest.city}`,
    short_label: nearest.in_service_zone ? `${nearest.city} Pin` : 'Custom GPS Pin',
    detected_city: nearest.city,
    nearest_service_city: nearest.city,
    in_service_zone: nearest.in_service_zone,
    distance_to_hub_km: nearest.distance_to_center_km,
    lat,
    lng,
    source: 'fallback',
  };

  if (options?.skipExternal) {
    return fallbackResult;
  }

  const cacheKey = `${lat.toFixed(4)}:${lng.toFixed(4)}`;
  const cached = reverseCache.get(cacheKey);
  if (cached && cached.expiresAt > Date.now()) {
    return cached.data;
  }

  try {
    const url =
      `https://nominatim.openstreetmap.org/reverse?format=jsonv2&zoom=18&addressdetails=1` +
      `&lat=${encodeURIComponent(String(lat))}&lon=${encodeURIComponent(String(lng))}`;

    const res = await fetch(url, {
      headers: { 'User-Agent': USER_AGENT, Accept: 'application/json' },
      signal: AbortSignal.timeout(4500),
    });
    if (!res.ok) throw new Error(`Nominatim HTTP ${res.status}`);

    const json = (await res.json()) as {
      display_name?: string;
      address?: Record<string, string | undefined>;
    };

    const address = json.display_name || fallbackResult.address;
    const detectedCity =
      json.address?.city ||
      json.address?.town ||
      json.address?.state_district ||
      json.address?.state ||
      nearest.city;

    const result: ReverseGeocodeResult = {
      address,
      short_label: formatNominatimShortLabel(json.address, address),
      detected_city: detectedCity,
      nearest_service_city: nearest.city,
      in_service_zone: nearest.in_service_zone,
      distance_to_hub_km: nearest.distance_to_center_km,
      lat,
      lng,
      source: 'nominatim-live',
    };

    reverseCache.set(cacheKey, { expiresAt: Date.now() + CACHE_TTL_MS, data: result });
    return result;
  } catch {
    return fallbackResult;
  }
}

function buildDirectWaypoints(
  fromLat: number,
  fromLng: number,
  toLat: number,
  toLng: number,
  steps = 8,
): Array<[number, number]> {
  const pts: Array<[number, number]> = [];
  for (let i = 0; i <= steps; i++) {
    const t = i / steps;
    pts.push([fromLat + (toLat - fromLat) * t, fromLng + (toLng - fromLng) * t]);
  }
  return pts;
}

export async function computeDeliveryRoute(
  fromLat: number,
  fromLng: number,
  toLat: number,
  toLng: number,
  options?: { skipExternal?: boolean },
): Promise<DeliveryRouteResult> {
  const directDist = haversineKm(fromLat, fromLng, toLat, toLng);
  const fallback: DeliveryRouteResult = {
    distance_km: directDist,
    travel_minutes: calculateTravelMinutes(directDist),
    waypoints: buildDirectWaypoints(fromLat, fromLng, toLat, toLng),
    source: 'direct-fallback',
  };

  if (options?.skipExternal) {
    return fallback;
  }

  const cacheKey = `${fromLat.toFixed(4)},${fromLng.toFixed(4)}->${toLat.toFixed(4)},${toLng.toFixed(4)}`;
  const cached = routeCache.get(cacheKey);
  if (cached && cached.expiresAt > Date.now()) {
    return cached.data;
  }

  try {
    const url =
      `https://router.project-osrm.org/route/v1/driving/${fromLng},${fromLat};${toLng},${toLat}` +
      `?overview=full&geometries=geojson`;
    const res = await fetch(url, { signal: AbortSignal.timeout(4500) });
    if (!res.ok) throw new Error(`OSRM HTTP ${res.status}`);

    const json = (await res.json()) as {
      routes?: Array<{
        distance?: number;
        geometry?: { coordinates?: Array<[number, number]> };
      }>;
    };

    const route = json.routes?.[0];
    const coords = route?.geometry?.coordinates;
    if (!route || !coords || coords.length < 2) {
      return fallback;
    }

    const roadKm =
      typeof route.distance === 'number' && route.distance > 0
        ? Number((route.distance / 1000).toFixed(2))
        : directDist;

    const result: DeliveryRouteResult = {
      distance_km: roadKm,
      travel_minutes: calculateTravelMinutes(roadKm),
      waypoints: coords.map(([lng, lat]) => [lat, lng] as [number, number]),
      source: 'osrm-live',
    };
    routeCache.set(cacheKey, { expiresAt: Date.now() + CACHE_TTL_MS, data: result });
    return result;
  } catch {
    return fallback;
  }
}
