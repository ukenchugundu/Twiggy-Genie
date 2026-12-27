export interface CityCentroid {
  city: string;
  lat: number;
  lng: number;
  defaultAddress: string;
}

export interface NeighborhoodHub {
  id: string;
  label: string;
  address: string;
  city: string;
  lat: number;
  lng: number;
}

export const SUPPORTED_CITIES = [
  'Bengaluru',
  'Mumbai',
  'Delhi',
  'Hyderabad',
  'Pune',
  'Chennai',
] as const;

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

export const CITY_NEIGHBORHOODS: NeighborhoodHub[] = [
  // Bengaluru
  { id: 'blr-mg', label: 'MG Road', address: 'MG Road, Bengaluru 560001', city: 'Bengaluru', lat: 12.96801, lng: 77.5871 },
  { id: 'blr-ind', label: 'Indiranagar 100ft Rd', address: '100 Feet Road, Indiranagar, Bengaluru 560038', city: 'Bengaluru', lat: 12.97837, lng: 77.64084 },
  { id: 'blr-krm', label: 'Koramangala 4th Block', address: '4th Block, Koramangala, Bengaluru 560034', city: 'Bengaluru', lat: 12.93519, lng: 77.62448 },
  { id: 'blr-wtf', label: 'Whitefield ITPL', address: 'ITPL Main Rd, Whitefield, Bengaluru 560066', city: 'Bengaluru', lat: 12.96982, lng: 77.74997 },
  // Mumbai
  { id: 'bom-bkc', label: 'Bandra Kurla Complex', address: 'Bandra Kurla Complex, Mumbai 400051', city: 'Mumbai', lat: 19.05897, lng: 72.87822 },
  { id: 'bom-bnd', label: 'Bandra West', address: 'Hill Road, Bandra West, Mumbai 400050', city: 'Mumbai', lat: 19.05444, lng: 72.84056 },
  { id: 'bom-lpr', label: 'Lower Parel', address: 'Senapati Bapat Marg, Lower Parel, Mumbai 400013', city: 'Mumbai', lat: 19.00083, lng: 72.83002 },
  { id: 'bom-pow', label: 'Powai Lake', address: 'Hiranandani Gardens, Powai, Mumbai 400076', city: 'Mumbai', lat: 19.11764, lng: 72.90604 },
  // Delhi
  { id: 'del-cp', label: 'Connaught Place', address: 'Outer Circle, Connaught Place, New Delhi 110001', city: 'Delhi', lat: 28.62248, lng: 77.21457 },
  { id: 'del-hk', label: 'Hauz Khas Village', address: 'Hauz Khas, New Delhi 110016', city: 'Delhi', lat: 28.54945, lng: 77.20014 },
  { id: 'del-skt', label: 'Saket Select Citywalk', address: 'District Centre, Saket, New Delhi 110017', city: 'Delhi', lat: 28.52861, lng: 77.21931 },
  { id: 'del-dwr', label: 'Dwarka Sector 12', address: 'Sector 12, Dwarka, New Delhi 110075', city: 'Delhi', lat: 28.59214, lng: 77.04605 },
  // Hyderabad
  { id: 'hyd-bh', label: 'Banjara Hills', address: 'Road No. 12, Banjara Hills, Hyderabad 500034', city: 'Hyderabad', lat: 17.38923, lng: 78.48036 },
  { id: 'hyd-htc', label: 'HITEC City', address: 'Madhapur HITEC City, Hyderabad 500081', city: 'Hyderabad', lat: 17.44346, lng: 78.37719 },
  { id: 'hyd-jh', label: 'Jubilee Hills', address: 'Road No. 36, Jubilee Hills, Hyderabad 500033', city: 'Hyderabad', lat: 17.43252, lng: 78.40705 },
  { id: 'hyd-gch', label: 'Gachibowli Financial', address: 'Nanakramguda, Gachibowli, Hyderabad 500032', city: 'Hyderabad', lat: 17.44008, lng: 78.34892 },
  // Pune
  { id: 'pnq-kp', label: 'Koregaon Park', address: 'Lane 5, Koregaon Park, Pune 411001', city: 'Pune', lat: 18.51159, lng: 73.87447 },
  { id: 'pnq-vn', label: 'Viman Nagar', address: 'Datta Mandir Chowk, Viman Nagar, Pune 411014', city: 'Pune', lat: 18.56792, lng: 73.91432 },
  { id: 'pnq-hnj', label: 'Hinjewadi Phase 1', address: 'Rajiv Gandhi Infotech Park, Hinjewadi, Pune 411057', city: 'Pune', lat: 18.59127, lng: 73.73891 },
  { id: 'pnq-bnr', label: 'Baner High Street', address: 'Baner Road, Baner, Pune 411045', city: 'Pune', lat: 18.55901, lng: 73.78678 },
  // Chennai
  { id: 'maa-tn', label: 'T. Nagar Pondy Bazaar', address: 'Pondy Bazaar, T. Nagar, Chennai 600017', city: 'Chennai', lat: 13.06893, lng: 80.27467 },
  { id: 'maa-ady', label: 'Adyar Besant Nagar', address: 'LB Road, Adyar, Chennai 600020', city: 'Chennai', lat: 13.00118, lng: 80.2565 },
  { id: 'maa-vel', label: 'Velachery Phoenix', address: 'Velachery Main Rd, Chennai 600042', city: 'Chennai', lat: 12.9815, lng: 80.218 },
  { id: 'maa-an', label: 'Anna Nagar Tower', address: '2nd Avenue, Anna Nagar, Chennai 600040', city: 'Chennai', lat: 13.08496, lng: 80.21012 },
];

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
