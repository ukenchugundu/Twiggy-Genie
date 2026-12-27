export interface CityCentroid {
  city: string;
  lat: number;
  lng: number;
  defaultAddress: string;
}

export const CITY_CENTROIDS: Record<string, CityCentroid> = {
  bengaluru: {
    city: 'Bengaluru',
    lat: 12.96801,
    lng: 77.5871,
    defaultAddress: 'MG Road, Indiranagar Border, Bengaluru 560001',
  },
  bangalore: {
    city: 'Bengaluru',
    lat: 12.96801,
    lng: 77.5871,
    defaultAddress: 'MG Road, Indiranagar Border, Bengaluru 560001',
  },
  mumbai: {
    city: 'Mumbai',
    lat: 19.05897,
    lng: 72.87822,
    defaultAddress: 'Bandra Kurla Complex, Mumbai 400051',
  },
  delhi: {
    city: 'Delhi',
    lat: 28.62248,
    lng: 77.21457,
    defaultAddress: 'Connaught Place, New Delhi 110001',
  },
  hyderabad: {
    city: 'Hyderabad',
    lat: 17.38923,
    lng: 78.48036,
    defaultAddress: 'Banjara Hills Road No. 12, Hyderabad 500034',
  },
  pune: {
    city: 'Pune',
    lat: 18.51159,
    lng: 73.87447,
    defaultAddress: 'Koregaon Park Lane 5, Pune 411001',
  },
  chennai: {
    city: 'Chennai',
    lat: 13.06893,
    lng: 80.27467,
    defaultAddress: 'T. Nagar Pondy Bazaar, Chennai 600017',
  },
};

export function resolveCityInfo(cityInput?: string): CityCentroid {
  const key = (cityInput ?? 'Bengaluru').trim().toLowerCase();
  return CITY_CENTROIDS[key] ?? CITY_CENTROIDS.bengaluru;
}

export function normalizeCityName(cityInput?: string): string {
  return resolveCityInfo(cityInput).city;
}

export function haversineKm(lat1: number, lng1: number, lat2: number, lng2: number): number {
  const R = 6371;
  const rad = Math.PI / 180;
  const dLat = (lat2 - lat1) * rad;
  const dLng = (lng2 - lng1) * rad;
  const a =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(lat1 * rad) * Math.cos(lat2 * rad) * Math.sin(dLng / 2) ** 2;
  const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
  return Number((R * c).toFixed(2));
}

export function calculateTravelMinutes(distanceKm: number): number {
  // Base pickup/handoff buffer (3 min) + 1.5 min/km urban two-wheeler travel
  return Math.max(4, Math.round(3 + distanceKm * 1.5));
}

export function calculateDeliveryEtaMinutes(
  prepMinutes: number,
  userLat: number,
  userLng: number,
  restLat: number,
  restLng: number,
): { distance_km: number; travel_minutes: number; delivery_eta_minutes: number } {
  const distance_km = haversineKm(userLat, userLng, restLat, restLng);
  const travel_minutes = calculateTravelMinutes(distance_km);
  return {
    distance_km,
    travel_minutes,
    delivery_eta_minutes: prepMinutes + travel_minutes,
  };
}
