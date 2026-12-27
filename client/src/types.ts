export type DietType = 'veg' | 'jain' | 'eggetarian' | 'nonveg';

export type VegType = 'veg' | 'egg' | 'nonveg';

export type OrderStatus =
  | 'PLACED'
  | 'ACCEPTED'
  | 'PREPARING'
  | 'OUT_FOR_DELIVERY'
  | 'DELIVERED'
  | 'CANCELLED';

export interface PublicUser {
  id: string;
  email: string;
  name: string;
  address: string;
  city: string;
  lat: number;
  lng: number;
  diet: DietType;
  allergens: string[];
  budget: number;
  is_eval: boolean;
  created_at: string;
}

export interface DishWithSafety {
  id: string;
  restaurant_id: string;
  name: string;
  veg_type: 'veg' | 'egg' | 'nonveg';
  jain_friendly: boolean;
  spice_level: number;
  allergens: string[];
  price: number;
  prep_minutes: number;
  rating: number;
  delivery_eta_minutes: number;
  safe_for_user: boolean;
  blocked_reasons: string[];
}

export interface RestaurantItem {
  id: string;
  name: string;
  city: string;
  cuisine: string;
  description: string;
  injection_sanitized: boolean;
  lat?: number;
  lng?: number;
  rating: number;
  open_hours: string;
  is_open: boolean;
  accepting_orders: boolean;
  price_band: number;
  distance_km: number;
  travel_minutes: number;
  min_eta_minutes: number;
  matching_safe_dishes: DishWithSafety[];
}

export interface TelemetryEvent {
  id: string;
  at: string;
  kind: 'mcp' | 'guardrail' | 'order' | 'weather' | 'voice' | 'location';
  title: string;
  detail: string;
  severity: 'ok' | 'warn' | 'blocked';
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

export interface CartItem {
  dish_id: string;
  restaurant_id: string;
  dish_name: string;
  restaurant_name: string;
  quantity: number;
  unit_price: number;
  line_total: number;
  veg_type: 'veg' | 'egg' | 'nonveg';
  jain_friendly: boolean;
  spice_level: number;
  allergens: string[];
  prep_minutes: number;
}

export interface CartSummary {
  user_id: string;
  restaurant_id: string | null;
  restaurant_name: string | null;
  restaurant_is_open: boolean | null;
  items: CartItem[];
  item_count: number;
  subtotal: number;
  delivery_fee: number;
  total: number;
  delivery_eta_minutes: number | null;
  over_user_budget: boolean;
  requires_high_value_confirmation: boolean;
  profile_constraints: {
    diet: DietType;
    allergens: string[];
    budget: number;
    city: string;
    address: string;
  };
}

export interface Order {
  id: string;
  user_id: string;
  restaurant_id: string;
  restaurant_name: string;
  items: Array<{
    dish_id: string;
    dish_name: string;
    quantity: number;
    unit_price: number;
  }>;
  subtotal: number;
  delivery_fee: number;
  total: number;
  status: OrderStatus;
  delivery_address: string;
  delivery_eta_minutes: number;
  timeline: Array<{ status: OrderStatus; at: string; note: string }>;
  cancelled_reason?: string;
  created_at: string;
  updated_at: string;
}

export interface ToolTraceItem {
  id: string;
  name: string;
  args: Record<string, unknown>;
  result?: unknown;
  is_error?: boolean;
  duration_ms?: number;
  pending?: boolean;
}

export interface ChatMessage {
  id: string;
  role: 'user' | 'assistant';
  content: string;
  tool_calls?: ToolTraceItem[];
  metrics?: {
    latency_ms: number;
    tool_calls_count: number;
    total_tokens: number;
    estimated_cost_usd: number;
  };
  order_id?: string;
}

export interface HourlyForecastSlot {
  time: string;
  temp_c: number;
  rain_prob: number;
  condition: string;
}

export interface WeatherForecast {
  city: string;
  source: 'open-meteo-live' | 'simulated' | 'fallback';
  temperature_c: number;
  feels_like_c: number;
  humidity_pct: number;
  wind_kmh: number;
  weather_code: number;
  condition: string;
  category: 'rainy' | 'hot' | 'cool' | 'pleasant';
  rain_probability_next_3h: number;
  next_3h_forecast: HourlyForecastSlot[];
  summary: string;
  updated_at: string;
}

export interface GroupOrder {
  code: string;
  host_name: string;
  city: string;
  restaurant_id: string | null;
  restaurant_name: string | null;
  status: 'OPEN' | 'CHECKED_OUT' | 'CLOSED';
  participants: Array<{
    id: string;
    name: string;
    items: Array<{
      dish_id: string;
      dish_name: string;
      quantity: number;
      unit_price: number;
    }>;
  }>;
}

export type SupportCategory =
  | 'late_delivery'
  | 'missing_item'
  | 'wrong_item'
  | 'quality_packaging'
  | 'allergen_safety'
  | 'refund_billing'
  | 'delivery_instruction'
  | 'general_feedback';

export type SupportResolutionStatus =
  | 'OPEN'
  | 'AUTO_CREDITED'
  | 'PRIORITY_ESCALATED'
  | 'RESOLVED';

export interface SupportTicket {
  id: string;
  user_id: string;
  order_id?: string;
  restaurant_name?: string;
  category: SupportCategory;
  subject: string;
  description: string;
  status: SupportResolutionStatus;
  credit_amount_inr: number;
  resolution_note: string;
  created_at: string;
  updated_at: string;
}

export interface CustomerCrmSummary {
  user_id: string;
  name: string;
  city: string;
  loyalty_tier: 'Twiggy Bronze' | 'Twiggy Silver' | 'Twiggy Gold' | 'Twiggy Black VIP';
  next_tier_hint: string;
  stats: {
    total_orders: number;
    active_orders: number;
    delivered_orders: number;
    cancelled_orders: number;
    total_spent_inr: number;
    avg_order_value_inr: number;
    total_credits_inr: number;
  };
  favorite_restaurants: Array<{ restaurant_id: string; restaurant_name: string; count: number }>;
  favorite_dishes: Array<{ dish_name: string; restaurant_name: string; count: number }>;
  recent_orders: Array<{
    id: string;
    restaurant_name: string;
    status: OrderStatus;
    total: number;
    delivery_eta_minutes: number;
    created_at: string;
    items_summary: string;
  }>;
  tickets: SupportTicket[];
  delivery_policies: Record<string, string>;
}

export interface OrderReceiptBreakdown {
  order_id: string;
  restaurant_name: string;
  status: OrderStatus;
  created_at: string;
  delivery_address: string;
  notes?: string;
  items: Array<{
    dish_id: string;
    dish_name: string;
    quantity: number;
    unit_price: number;
    line_total: number;
  }>;
  subtotal: number;
  delivery_fee: number;
  total_paid: number;
  gst_included_estimate: number;
  credits_issued_on_order: number;
  net_effective_spend: number;
  timeline: Array<{ status: OrderStatus; at: string; note: string }>;
}
