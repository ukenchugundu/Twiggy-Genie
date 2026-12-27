export type DietType = 'veg' | 'jain' | 'eggetarian' | 'nonveg';

export type VegType = 'veg' | 'egg' | 'nonveg';

export type OrderStatus =
  | 'PLACED'
  | 'ACCEPTED'
  | 'PREPARING'
  | 'OUT_FOR_DELIVERY'
  | 'DELIVERED'
  | 'CANCELLED';

export interface Restaurant {
  id: string;
  name: string;
  city: string;
  cuisine: string;
  description: string;
  lat: number;
  lng: number;
  rating: number;
  open_hours: string;
  is_open: boolean;
  price_band: number;
}

export interface Dish {
  id: string;
  restaurant_id: string;
  name: string;
  veg_type: VegType;
  jain_friendly: boolean;
  spice_level: number; // 0 to 5
  allergens: string[];
  price: number;
  prep_minutes: number;
  rating: number;
}

export interface User {
  id: string;
  email: string;
  password_hash: string;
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

export type PublicUser = Omit<User, 'password_hash'>;

export interface CartItem {
  dish_id: string;
  restaurant_id: string;
  dish_name: string;
  restaurant_name: string;
  quantity: number;
  unit_price: number;
  veg_type: VegType;
  jain_friendly: boolean;
  spice_level: number;
  allergens: string[];
  prep_minutes: number;
}

export interface Cart {
  user_id: string;
  restaurant_id: string | null;
  restaurant_name: string | null;
  items: CartItem[];
  updated_at: string;
}

export interface OrderConfirmation {
  confirmation_id: string;
  user_id: string;
  restaurant_id: string;
  restaurant_name: string;
  items: CartItem[];
  subtotal: number;
  delivery_fee: number;
  total: number;
  delivery_eta_minutes: number;
  delivery_address: string;
  notes?: string;
  requires_high_value_reconfirm: boolean;
  over_user_budget: boolean;
  expires_at: string;
  used: boolean;
  created_at: string;
}

export interface OrderTimelineEntry {
  status: OrderStatus;
  at: string;
  note: string;
}

export interface Order {
  id: string;
  user_id: string;
  restaurant_id: string;
  restaurant_name: string;
  items: CartItem[];
  subtotal: number;
  delivery_fee: number;
  total: number;
  status: OrderStatus;
  delivery_address: string;
  delivery_eta_minutes: number;
  confirmation_id: string;
  notes?: string;
  timeline: OrderTimelineEntry[];
  cancelled_reason?: string;
  created_at: string;
  updated_at: string;
}

export interface ChatMessageRecord {
  role: 'user' | 'assistant';
  content: string;
  tool_calls?: ToolTraceItem[];
  created_at: string;
}

export interface ToolTraceItem {
  id: string;
  name: string;
  args: Record<string, unknown>;
  result?: unknown;
  is_error?: boolean;
  duration_ms?: number;
}

export interface ChatSession {
  id: string;
  user_id: string;
  title: string;
  previous_interaction_id?: string | null;
  messages: ChatMessageRecord[];
  created_at: string;
  updated_at: string;
}

export interface GroupOrderParticipant {
  id: string;
  name: string;
  items: CartItem[];
  added_at: string;
}

export interface GroupOrder {
  code: string;
  host_user_id: string;
  host_name: string;
  city: string;
  restaurant_id: string | null;
  restaurant_name: string | null;
  status: 'OPEN' | 'CHECKED_OUT' | 'CLOSED';
  participants: GroupOrderParticipant[];
  order_id?: string | null;
  created_at: string;
  expires_at: string;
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
