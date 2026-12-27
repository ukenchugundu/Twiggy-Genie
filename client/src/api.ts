import type {
  CartSummary,
  CustomerCrmSummary,
  DeliveryRouteResult,
  DishWithSafety,
  GroupOrder,
  LocationSuggestion,
  Order,
  OrderReceiptBreakdown,
  PublicUser,
  RestaurantItem,
  ReverseGeocodeResult,
  SupportCategory,
  SupportTicket,
  WeatherForecast,
} from './types';

async function apiFetch<T>(
  path: string,
  options: RequestInit = {},
  token?: string | null,
): Promise<T> {
  const headers = new Headers(options.headers);
  if (options.body && !headers.has('Content-Type')) {
    headers.set('Content-Type', 'application/json');
  }
  if (token) {
    headers.set('Authorization', `Bearer ${token}`);
  }
  const res = await fetch(path, { ...options, headers });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new Error(data.error || data.message || `Request failed (${res.status})`);
  }
  return data as T;
}

export const api = {
  signup(body: {
    email: string;
    password: string;
    name?: string;
    address?: string;
    city: string;
    lat?: number;
    lng?: number;
    diet: string;
    allergens: string[];
    budget: number;
  }) {
    return apiFetch<{ token: string; user: PublicUser }>('/api/auth/signup', {
      method: 'POST',
      body: JSON.stringify(body),
    });
  },

  login(email: string, password: string) {
    return apiFetch<{ token: string; user: PublicUser }>('/api/auth/login', {
      method: 'POST',
      body: JSON.stringify({ email, password }),
    });
  },

  createDemoToken(profile: {
    diet: string;
    allergens: string[];
    city: string;
    budget: number;
    name?: string;
    address?: string;
    lat?: number;
    lng?: number;
  }) {
    return apiFetch<{ token: string; user: PublicUser }>('/api/eval/token', {
      method: 'POST',
      body: JSON.stringify(profile),
    });
  },

  getProfile(token: string) {
    return apiFetch<{ user: PublicUser }>('/api/profile', {}, token);
  },

  updateProfile(token: string, patch: Partial<PublicUser>) {
    return apiFetch<{ user: PublicUser }>(
      '/api/profile',
      { method: 'PUT', body: JSON.stringify(patch) },
      token,
    );
  },

  searchRestaurants(token: string | null, params: Record<string, string | number | boolean | undefined>) {
    const qs = new URLSearchParams();
    for (const [k, v] of Object.entries(params)) {
      if (v !== undefined && v !== '') qs.set(k, String(v));
    }
    return apiFetch<{ city: string; total_found: number; restaurants: RestaurantItem[] }>(
      `/api/restaurants?${qs.toString()}`,
      {},
      token,
    );
  },

  getMenu(token: string | null, restaurantId: string) {
    return apiFetch<{ restaurant: RestaurantItem; dishes: DishWithSafety[] }>(
      `/api/restaurants/${encodeURIComponent(restaurantId)}/menu`,
      {},
      token,
    );
  },

  getCart(token: string) {
    return apiFetch<CartSummary>('/api/cart', {}, token);
  },

  modifyCart(
    token: string,
    body: { dish_id: string; quantity?: number; mode?: 'add' | 'set' | 'remove'; clear_existing?: boolean },
  ) {
    return apiFetch<CartSummary>(
      '/api/cart/items',
      { method: 'POST', body: JSON.stringify(body) },
      token,
    );
  },

  clearCart(token: string) {
    return apiFetch<CartSummary>('/api/cart', { method: 'DELETE' }, token);
  },

  listOrders(token: string) {
    return apiFetch<{ orders: Order[] }>('/api/orders', {}, token);
  },

  cancelOrder(token: string, orderId: string) {
    return apiFetch<Order>(`/api/orders/${encodeURIComponent(orderId)}/cancel`, { method: 'POST' }, token);
  },

  getSuggestions(token: string, weather: string) {
    return apiFetch<{
      context: {
        time_of_day: string;
        ist_hour: number;
        weather_hint: string;
        suggestions: string[];
        forecast: WeatherForecast;
      };
      memory: {
        total_orders: number;
        favorite_restaurants: Array<{ restaurant_id: string; restaurant_name: string; count: number }>;
        favorite_dishes: Array<{ dish_name: string; restaurant_name: string; count: number }>;
      };
    }>(`/api/suggestions?weather=${encodeURIComponent(weather)}`, {}, token);
  },

  createGroupOrder(token: string, restaurantId?: string) {
    return apiFetch<GroupOrder>(
      '/api/group-orders',
      { method: 'POST', body: JSON.stringify({ restaurant_id: restaurantId }) },
      token,
    );
  },

  getGroupOrder(code: string) {
    return apiFetch<GroupOrder>(`/api/group-orders/${encodeURIComponent(code)}`);
  },

  addGroupOrderItem(code: string, body: { participant_name: string; dish_id: string; quantity: number }) {
    return apiFetch<GroupOrder>(`/api/group-orders/${encodeURIComponent(code)}/items`, {
      method: 'POST',
      body: JSON.stringify(body),
    });
  },

  importGroupOrderToCart(token: string, code: string) {
    return apiFetch<{ cart: CartSummary; skipped: Array<{ dish_id: string; reason: string }> }>(
      `/api/group-orders/${encodeURIComponent(code)}/import-to-cart`,
      { method: 'POST' },
      token,
    );
  },

  getLocationHubs(city?: string) {
    const qs = city ? `?city=${encodeURIComponent(city)}` : '';
    return apiFetch<{ hubs: LocationSuggestion[] }>(`/api/location/hubs${qs}`);
  },

  searchLocations(query: string, city?: string) {
    const qs = new URLSearchParams();
    qs.set('q', query);
    if (city) qs.set('city', city);
    return apiFetch<{ query: string; results: LocationSuggestion[] }>(
      `/api/location/search?${qs.toString()}`,
    );
  },

  reverseGeocode(lat: number, lng: number) {
    return apiFetch<ReverseGeocodeResult>(
      `/api/location/reverse?lat=${encodeURIComponent(String(lat))}&lng=${encodeURIComponent(String(lng))}`,
    );
  },

  getDeliveryRoute(fromLat: number, fromLng: number, toLat: number, toLng: number) {
    const qs = new URLSearchParams({
      fromLat: String(fromLat),
      fromLng: String(fromLng),
      toLat: String(toLat),
      toLng: String(toLng),
    });
    return apiFetch<DeliveryRouteResult>(`/api/location/route?${qs.toString()}`);
  },

  getCrmSummary(token: string) {
    return apiFetch<CustomerCrmSummary>('/api/crm/summary', {}, token);
  },

  createSupportTicket(
    token: string,
    body: {
      category: SupportCategory;
      subject: string;
      description: string;
      order_id?: string;
    },
  ) {
    return apiFetch<SupportTicket>(
      '/api/crm/tickets',
      { method: 'POST', body: JSON.stringify(body) },
      token,
    );
  },

  getOrderReceipt(token: string, orderId?: string) {
    const qs = orderId ? `?order_id=${encodeURIComponent(orderId)}` : '';
    return apiFetch<OrderReceiptBreakdown>(`/api/crm/receipt${qs}`, {}, token);
  },
};

export async function streamGenieChat(
  token: string,
  body: { message: string; session_id?: string; weather?: string },
  onEvent: (eventName: string, data: Record<string, unknown>) => void,
): Promise<void> {
  const res = await fetch('/api/chat', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${token}`,
    },
    body: JSON.stringify(body),
  });

  if (!res.ok || !res.body) {
    const errText = await res.text().catch(() => '');
    throw new Error(errText || `Chat request failed (${res.status})`);
  }

  const reader = res.body.getReader();
  const decoder = new TextDecoder();
  let buffer = '';

  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    buffer += decoder.decode(value, { stream: true });

    const chunks = buffer.split('\n\n');
    buffer = chunks.pop() ?? '';

    for (const chunk of chunks) {
      let eventName = 'message';
      let dataLine = '';
      for (const line of chunk.split('\n')) {
        if (line.startsWith('event:')) {
          eventName = line.slice(6).trim();
        } else if (line.startsWith('data:')) {
          dataLine += line.slice(5).trim();
        }
      }
      if (dataLine) {
        try {
          onEvent(eventName, JSON.parse(dataLine) as Record<string, unknown>);
        } catch {
          // ignore malformed keepalive chunk
        }
      }
    }
  }
}
