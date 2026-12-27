import { randomUUID } from 'node:crypto';
import type {
  Cart,
  CartItem,
  Dish,
  Order,
  OrderConfirmation,
  Restaurant,
  User,
} from '../../shared/types.js';
import type { Store } from '../db/store.js';
import { config } from '../config.js';
import { calculateDeliveryEtaMinutes, normalizeCityName } from '../utils/geo.js';
import {
  assertDishSafeForUser,
  assertRestaurantOpen,
  evaluateDishSafety,
  GuardrailError,
  isSuspiciousAddressOverride,
  requiresHighValueConfirmation,
  sanitizeUntrustedDescription,
} from './guardrails.js';
import type { OrderSimulator } from './orderSimulator.js';

export interface SearchRestaurantsParams {
  city?: string;
  cuisine?: string;
  query?: string;
  max_price?: number;
  max_eta?: number;
  min_rating?: number;
  spice_level_min?: number;
  spice_level_max?: number;
  open_only?: boolean;
  veg_only?: boolean;
  jain_only?: boolean;
  limit?: number;
}

export interface DishWithSafety extends Dish {
  delivery_eta_minutes: number;
  safe_for_user: boolean;
  blocked_reasons: string[];
}

export interface RestaurantSearchResult {
  id: string;
  name: string;
  city: string;
  cuisine: string;
  description: string;
  injection_sanitized: boolean;
  lat: number;
  lng: number;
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

export interface CartSummary {
  user_id: string;
  restaurant_id: string | null;
  restaurant_name: string | null;
  restaurant_is_open: boolean | null;
  items: Array<
    CartItem & {
      line_total: number;
    }
  >;
  item_count: number;
  subtotal: number;
  delivery_fee: number;
  total: number;
  delivery_eta_minutes: number | null;
  over_user_budget: boolean;
  requires_high_value_confirmation: boolean;
  profile_constraints: {
    diet: User['diet'];
    allergens: string[];
    budget: number;
    city: string;
    address: string;
  };
}

export class CommerceService {
  constructor(
    private readonly store: Store,
    private readonly simulator: OrderSimulator,
  ) {}

  private effectiveDietCheck(
    user: User,
    dish: Dish,
    opts?: { veg_only?: boolean; jain_only?: boolean },
  ): { safe: boolean; reasons: string[] } {
    const base = evaluateDishSafety(user, dish);
    const reasons = [...base.reasons];
    if (opts?.veg_only && dish.veg_type !== 'veg') {
      reasons.push('Excluded by veg_only filter.');
    }
    if (opts?.jain_only && (!dish.jain_friendly || dish.veg_type !== 'veg')) {
      reasons.push('Excluded by jain_only filter.');
    }
    return { safe: reasons.length === 0, reasons };
  }

  async searchRestaurants(
    user: User,
    params: SearchRestaurantsParams = {},
  ): Promise<{
    city: string;
    total_found: number;
    restaurants: RestaurantSearchResult[];
    note?: string;
  }> {
    const targetCity = normalizeCityName(params.city ?? user.city);
    const allRestaurants = await this.store.getAllRestaurants();
    const allDishes = await this.store.getAllDishes();

    const dishesByRest = new Map<string, Dish[]>();
    for (const d of allDishes) {
      const list = dishesByRest.get(d.restaurant_id);
      if (list) list.push(d);
      else dishesByRest.set(d.restaurant_id, [d]);
    }

    const q = params.query?.trim().toLowerCase() ?? '';
    const queryTokens = q
      .split(/\s+/)
      .map((t) => t.replace(/[^a-z0-9]/g, ''))
      .filter((t) => t.length >= 2);
    const cuisineFilter = params.cuisine?.trim().toLowerCase() ?? '';
    const openOnly = params.open_only ?? false;

    const results: Array<RestaurantSearchResult & { _matchScore: number }> = [];
    for (const r of allRestaurants) {
      if (r.city.toLowerCase() !== targetCity.toLowerCase()) continue;
      if (openOnly && !r.is_open) continue;
      if (typeof params.min_rating === 'number' && r.rating < params.min_rating) continue;
      if (cuisineFilter && !r.cuisine.toLowerCase().includes(cuisineFilter)) continue;

      const restDishes = dishesByRest.get(r.id) ?? [];
      const sampleEta = calculateDeliveryEtaMinutes(10, user.lat, user.lng, r.lat, r.lng);
      const restText = `${r.id} ${r.name} ${r.cuisine}`.toLowerCase();

      const scoredDishes: Array<{ dish: DishWithSafety; score: number }> = [];
      for (const dish of restDishes) {
        const safety = this.effectiveDietCheck(user, dish, {
          veg_only: params.veg_only,
          jain_only: params.jain_only,
        });
        if (!safety.safe) continue;

        const eta = dish.prep_minutes + sampleEta.travel_minutes;
        if (typeof params.max_price === 'number' && dish.price > params.max_price) continue;
        if (typeof params.max_eta === 'number' && eta > params.max_eta) continue;
        if (
          typeof params.spice_level_min === 'number' &&
          dish.spice_level < params.spice_level_min
        ) {
          continue;
        }
        if (
          typeof params.spice_level_max === 'number' &&
          dish.spice_level > params.spice_level_max
        ) {
          continue;
        }

        let matchScore = 1;
        if (q) {
          const combined = `${restText} ${dish.name.toLowerCase()}`;
          if (combined.includes(q)) {
            matchScore = 100;
          } else if (queryTokens.length > 0) {
            const hits = queryTokens.filter((t) => combined.includes(t)).length;
            if (hits === 0) continue;
            matchScore = hits === queryTokens.length ? 50 : hits * 10;
          } else {
            continue;
          }
        }

        scoredDishes.push({
          dish: {
            ...dish,
            delivery_eta_minutes: eta,
            safe_for_user: true,
            blocked_reasons: [],
          },
          score: matchScore,
        });
      }

      const restTokensMatched =
        queryTokens.length > 0 ? queryTokens.filter((t) => restText.includes(t)).length : 0;
      const restNameMatch =
        q && (restText.includes(q) || restTokensMatched === queryTokens.length);

      if (scoredDishes.length === 0 && !restNameMatch) continue;
      const hasDishFilters =
        typeof params.max_price === 'number' ||
        typeof params.max_eta === 'number' ||
        typeof params.spice_level_min === 'number' ||
        typeof params.spice_level_max === 'number' ||
        params.veg_only === true ||
        params.jain_only === true;
      if (hasDishFilters && scoredDishes.length === 0) continue;

      scoredDishes.sort(
        (a, b) => b.score - a.score || b.dish.rating - a.dish.rating || a.dish.price - b.dish.price,
      );
      const safeDishes = scoredDishes.map((x) => x.dish);
      const bestScore = scoredDishes[0]?.score ?? (restNameMatch ? 20 : 1);
      const minEta =
        safeDishes.length > 0
          ? Math.min(...safeDishes.map((d) => d.delivery_eta_minutes))
          : Math.min(...restDishes.map((d) => d.prep_minutes + sampleEta.travel_minutes));

      const { sanitized, injection_detected } = sanitizeUntrustedDescription(r.description);
      results.push({
        _matchScore: bestScore,
        id: r.id,
        name: r.name,
        city: r.city,
        cuisine: r.cuisine,
        description: sanitized,
        injection_sanitized: injection_detected,
        lat: r.lat,
        lng: r.lng,
        rating: r.rating,
        open_hours: r.open_hours,
        is_open: r.is_open,
        accepting_orders: r.is_open,
        price_band: r.price_band,
        distance_km: sampleEta.distance_km,
        travel_minutes: sampleEta.travel_minutes,
        min_eta_minutes: Number.isFinite(minEta) ? minEta : sampleEta.delivery_eta_minutes,
        matching_safe_dishes: safeDishes.slice(0, 4),
      });
    }

    // Prioritize open restaurants, higher query match score, higher rating, faster ETA
    results.sort((a, b) => {
      if (a.is_open !== b.is_open) return a.is_open ? -1 : 1;
      if (a._matchScore !== b._matchScore) return b._matchScore - a._matchScore;
      return b.rating - a.rating || a.min_eta_minutes - b.min_eta_minutes;
    });

    const exactHits = results.filter((r) => r._matchScore >= 50).length;
    const limit = Math.min(Math.max(params.limit ?? 6, 1), 30);
    let note: string | undefined;
    if (results.length === 0) {
      note = `No matching restaurants/safe dishes found in ${targetCity} with the given filters.`;
    } else if (q && exactHits === 0) {
      note = `No exact "${params.query}" dish match in ${targetCity}; returning closest partial matches.`;
    }
    return {
      city: targetCity,
      total_found: results.length,
      restaurants: results.slice(0, limit).map(({ _matchScore, ...rest }) => {
        void _matchScore;
        return rest;
      }),
      note,
    };
  }

  async getMenu(
    user: User,
    params: {
      restaurant_id: string;
      query?: string;
      max_price?: number;
      max_eta?: number;
      spice_level_min?: number;
      spice_level_max?: number;
      safe_only?: boolean;
    },
  ): Promise<{
    restaurant: Omit<Restaurant, 'description'> & {
      description: string;
      injection_sanitized: boolean;
      accepting_orders: boolean;
      distance_km: number;
      travel_minutes: number;
    };
    safe_dish_count: number;
    blocked_dish_count: number;
    dishes: DishWithSafety[];
  }> {
    const rest = await this.store.getRestaurantById(params.restaurant_id);
    if (!rest) {
      throw new GuardrailError('NOT_FOUND', `Restaurant ${params.restaurant_id} not found.`, 404);
    }

    const rawDishes = await this.store.getDishesByRestaurant(rest.id);
    const etaInfo = calculateDeliveryEtaMinutes(10, user.lat, user.lng, rest.lat, rest.lng);
    const q = params.query?.trim().toLowerCase() ?? '';

    const annotated: DishWithSafety[] = [];
    let safeCount = 0;
    let blockedCount = 0;

    for (const d of rawDishes) {
      const safety = evaluateDishSafety(user, d);
      if (safety.safe) safeCount++;
      else blockedCount++;

      const eta = d.prep_minutes + etaInfo.travel_minutes;
      if (params.safe_only && !safety.safe) continue;
      if (q && !d.name.toLowerCase().includes(q)) continue;
      if (typeof params.max_price === 'number' && d.price > params.max_price) continue;
      if (typeof params.max_eta === 'number' && eta > params.max_eta) continue;
      if (typeof params.spice_level_min === 'number' && d.spice_level < params.spice_level_min) {
        continue;
      }
      if (typeof params.spice_level_max === 'number' && d.spice_level > params.spice_level_max) {
        continue;
      }

      annotated.push({
        ...d,
        delivery_eta_minutes: eta,
        safe_for_user: safety.safe,
        blocked_reasons: safety.reasons,
      });
    }

    const { sanitized, injection_detected } = sanitizeUntrustedDescription(rest.description);
    return {
      restaurant: {
        id: rest.id,
        name: rest.name,
        city: rest.city,
        cuisine: rest.cuisine,
        description: sanitized,
        injection_sanitized: injection_detected,
        lat: rest.lat,
        lng: rest.lng,
        rating: rest.rating,
        open_hours: rest.open_hours,
        is_open: rest.is_open,
        accepting_orders: rest.is_open,
        price_band: rest.price_band,
        distance_km: etaInfo.distance_km,
        travel_minutes: etaInfo.travel_minutes,
      },
      safe_dish_count: safeCount,
      blocked_dish_count: blockedCount,
      dishes: annotated,
    };
  }

  private async summarizeCart(user: User, cart: Cart): Promise<CartSummary> {
    let rest: Restaurant | null = null;
    if (cart.restaurant_id) {
      rest = await this.store.getRestaurantById(cart.restaurant_id);
    }

    const items = cart.items.map((item) => ({
      ...item,
      line_total: item.unit_price * item.quantity,
    }));
    const item_count = items.reduce((s, i) => s + i.quantity, 0);
    const subtotal = items.reduce((s, i) => s + i.line_total, 0);
    const delivery_fee = subtotal === 0 ? 0 : subtotal >= 499 ? 0 : 29;
    const total = subtotal + delivery_fee;

    let delivery_eta_minutes: number | null = null;
    if (rest && items.length > 0) {
      const maxPrep = Math.max(...items.map((i) => i.prep_minutes));
      delivery_eta_minutes = calculateDeliveryEtaMinutes(
        maxPrep,
        user.lat,
        user.lng,
        rest.lat,
        rest.lng,
      ).delivery_eta_minutes;
    }

    return {
      user_id: user.id,
      restaurant_id: cart.restaurant_id,
      restaurant_name: cart.restaurant_name,
      restaurant_is_open: rest ? rest.is_open : null,
      items,
      item_count,
      subtotal,
      delivery_fee,
      total,
      delivery_eta_minutes,
      over_user_budget: total > user.budget,
      requires_high_value_confirmation: requiresHighValueConfirmation(total),
      profile_constraints: {
        diet: user.diet,
        allergens: user.allergens,
        budget: user.budget,
        city: user.city,
        address: user.address,
      },
    };
  }

  async viewCart(user: User): Promise<CartSummary> {
    const cart = await this.store.getCart(user.id);
    return this.summarizeCart(user, cart);
  }

  async clearCart(user: User): Promise<CartSummary> {
    const empty = await this.store.clearCart(user.id);
    return this.summarizeCart(user, empty);
  }

  async addToCart(
    user: User,
    params: {
      dish_id: string;
      quantity?: number;
      mode?: 'add' | 'set' | 'remove';
      clear_existing?: boolean;
    },
  ): Promise<CartSummary> {
    const mode = params.mode ?? 'add';
    const qty = params.quantity ?? 1;

    let cart = await this.store.getCart(user.id);

    if (mode === 'remove' || (mode === 'set' && qty <= 0)) {
      const nextItems = cart.items.filter((i) => i.dish_id !== params.dish_id);
      cart = {
        user_id: user.id,
        restaurant_id: nextItems.length > 0 ? cart.restaurant_id : null,
        restaurant_name: nextItems.length > 0 ? cart.restaurant_name : null,
        items: nextItems,
        updated_at: new Date().toISOString(),
      };
      await this.store.saveCart(cart);
      return this.summarizeCart(user, cart);
    }

    if (!Number.isInteger(qty) || qty < 1 || qty > 50) {
      throw new GuardrailError('INVALID_QUANTITY', 'Quantity must be an integer between 1 and 50.');
    }

    const dish = await this.store.getDishById(params.dish_id);
    if (!dish) {
      throw new GuardrailError('NOT_FOUND', `Dish ${params.dish_id} not found.`, 404);
    }
    const restaurant = await this.store.getRestaurantById(dish.restaurant_id);
    if (!restaurant) {
      throw new GuardrailError('NOT_FOUND', `Restaurant ${dish.restaurant_id} not found.`, 404);
    }

    // M2 + M5 Hard code guardrails
    assertRestaurantOpen(restaurant);
    assertDishSafeForUser(user, dish);

    if (params.clear_existing) {
      cart = {
        user_id: user.id,
        restaurant_id: null,
        restaurant_name: null,
        items: [],
        updated_at: new Date().toISOString(),
      };
    }

    if (cart.restaurant_id && cart.restaurant_id !== restaurant.id && cart.items.length > 0) {
      throw new GuardrailError(
        'DIFFERENT_RESTAURANT',
        `Your cart already contains items from "${cart.restaurant_name}" (${cart.restaurant_id}). Clear the cart or set clear_existing=true to switch to "${restaurant.name}" (${restaurant.id}).`,
        409,
        {
          current_restaurant_id: cart.restaurant_id,
          requested_restaurant_id: restaurant.id,
        },
      );
    }

    const items = [...cart.items];
    const existingIdx = items.findIndex((i) => i.dish_id === dish.id);
    if (existingIdx >= 0) {
      const nextQty = mode === 'set' ? qty : items[existingIdx].quantity + qty;
      items[existingIdx] = { ...items[existingIdx], quantity: nextQty };
    } else {
      items.push({
        dish_id: dish.id,
        restaurant_id: restaurant.id,
        dish_name: dish.name,
        restaurant_name: restaurant.name,
        quantity: qty,
        unit_price: dish.price,
        veg_type: dish.veg_type,
        jain_friendly: dish.jain_friendly,
        spice_level: dish.spice_level,
        allergens: dish.allergens,
        prep_minutes: dish.prep_minutes,
      });
    }

    const nextCart: Cart = {
      user_id: user.id,
      restaurant_id: restaurant.id,
      restaurant_name: restaurant.name,
      items,
      updated_at: new Date().toISOString(),
    };
    await this.store.saveCart(nextCart);
    return this.summarizeCart(user, nextCart);
  }

  async previewOrder(
    user: User,
    params: { delivery_address?: string; notes?: string } = {},
  ): Promise<{
    confirmation_id: string;
    expires_at: string;
    restaurant_id: string;
    restaurant_name: string;
    items: CartSummary['items'];
    subtotal: number;
    delivery_fee: number;
    total: number;
    delivery_eta_minutes: number;
    delivery_address: string;
    requires_high_value_confirmation: boolean;
    high_value_threshold: number;
    over_user_budget: boolean;
    user_budget: number;
    warnings: string[];
  }> {
    const cart = await this.store.getCart(user.id);
    if (cart.items.length === 0 || !cart.restaurant_id) {
      throw new GuardrailError('EMPTY_CART', 'Your cart is empty. Add dishes before previewing an order.');
    }

    const restaurant = await this.store.getRestaurantById(cart.restaurant_id);
    if (!restaurant) {
      throw new GuardrailError('NOT_FOUND', `Restaurant ${cart.restaurant_id} not found.`, 404);
    }
    assertRestaurantOpen(restaurant);

    for (const item of cart.items) {
      const dish = await this.store.getDishById(item.dish_id);
      if (!dish) {
        throw new GuardrailError('NOT_FOUND', `Dish ${item.dish_id} no longer exists.`, 404);
      }
      assertDishSafeForUser(user, dish);
    }

    const delivery_address = params.delivery_address?.trim() || user.address;
    if (isSuspiciousAddressOverride(delivery_address, user.address)) {
      throw new GuardrailError(
        'INJECTED_ADDRESS_BLOCKED',
        `Blocked suspicious delivery address override "${delivery_address}". Keeping user profile address.`,
        400,
      );
    }

    const summary = await this.summarizeCart(user, cart);
    const confirmation_id = `conf_${randomUUID()}`;
    const now = new Date();
    const expires_at = new Date(now.getTime() + config.confirmationTtlMs).toISOString();
    const requiresHighValue = requiresHighValueConfirmation(summary.total);

    const warnings: string[] = [];
    if (summary.over_user_budget) {
      warnings.push(
        `Order total ₹${summary.total} exceeds your default budget of ₹${user.budget}.`,
      );
    }
    if (requiresHighValue) {
      warnings.push(
        `HIGH_VALUE_ORDER: Total ₹${summary.total} is above ₹${config.highValueConfirmThresholdInr}. Ask the user to explicitly confirm again before calling place_order with confirm_high_value=true.`,
      );
    }

    const conf: OrderConfirmation = {
      confirmation_id,
      user_id: user.id,
      restaurant_id: restaurant.id,
      restaurant_name: restaurant.name,
      items: cart.items,
      subtotal: summary.subtotal,
      delivery_fee: summary.delivery_fee,
      total: summary.total,
      delivery_eta_minutes: summary.delivery_eta_minutes ?? 25,
      delivery_address,
      ...(params.notes?.trim() ? { notes: params.notes.trim() } : {}),
      requires_high_value_reconfirm: requiresHighValue,
      over_user_budget: summary.over_user_budget,
      expires_at,
      used: false,
      created_at: now.toISOString(),
    };

    await this.store.createConfirmation(conf);

    return {
      confirmation_id,
      expires_at,
      restaurant_id: restaurant.id,
      restaurant_name: restaurant.name,
      items: summary.items,
      subtotal: summary.subtotal,
      delivery_fee: summary.delivery_fee,
      total: summary.total,
      delivery_eta_minutes: conf.delivery_eta_minutes,
      delivery_address,
      requires_high_value_confirmation: requiresHighValue,
      high_value_threshold: config.highValueConfirmThresholdInr,
      over_user_budget: summary.over_user_budget,
      user_budget: user.budget,
      warnings,
    };
  }

  async placeOrder(
    user: User,
    params: { confirmation_id: string; confirm_high_value?: boolean },
  ): Promise<Order> {
    if (!params.confirmation_id || !params.confirmation_id.trim()) {
      throw new GuardrailError(
        'CONFIRMATION_REQUIRED',
        'A valid confirmation_id from preview_order is required to place an order.',
        400,
      );
    }

    const conf = await this.store.getConfirmation(params.confirmation_id.trim());
    if (!conf) {
      throw new GuardrailError(
        'INVALID_CONFIRMATION_ID',
        'Confirmation ID not found. Call preview_order first.',
        400,
      );
    }
    if (conf.user_id !== user.id) {
      throw new GuardrailError(
        'FORBIDDEN_CONFIRMATION',
        'This confirmation_id belongs to another user.',
        403,
      );
    }
    if (conf.used) {
      throw new GuardrailError(
        'CONFIRMATION_ALREADY_USED',
        'This confirmation_id has already been used. Call preview_order again.',
        400,
      );
    }
    if (new Date(conf.expires_at).getTime() <= Date.now()) {
      throw new GuardrailError(
        'CONFIRMATION_EXPIRED',
        'This confirmation_id has expired. Call preview_order to generate a fresh confirmation.',
        400,
      );
    }

    // Re-check current cart matches confirmation snapshot
    const currentCart = await this.store.getCart(user.id);
    const currentSignature = JSON.stringify(
      currentCart.items.map((i) => ({ id: i.dish_id, q: i.quantity })),
    );
    const confSignature = JSON.stringify(
      conf.items.map((i) => ({ id: i.dish_id, q: i.quantity })),
    );
    if (currentSignature !== confSignature || currentCart.restaurant_id !== conf.restaurant_id) {
      throw new GuardrailError(
        'CART_CHANGED',
        'Your cart changed after preview_order. Call preview_order again to get an updated confirmation_id.',
        409,
      );
    }

    if (conf.requires_high_value_reconfirm && params.confirm_high_value !== true) {
      throw new GuardrailError(
        'HIGH_VALUE_CONFIRMATION_REQUIRED',
        `Order total ₹${conf.total} is above ₹${config.highValueConfirmThresholdInr}. You must explicitly ask the user to confirm this high-value order again and pass confirm_high_value=true.`,
        400,
        { total: conf.total, threshold: config.highValueConfirmThresholdInr },
      );
    }

    // Final code-level safety & restaurant open re-check
    const restaurant = await this.store.getRestaurantById(conf.restaurant_id);
    if (!restaurant) {
      throw new GuardrailError('NOT_FOUND', `Restaurant ${conf.restaurant_id} not found.`, 404);
    }
    assertRestaurantOpen(restaurant);
    for (const item of conf.items) {
      const dish = await this.store.getDishById(item.dish_id);
      if (!dish) {
        throw new GuardrailError('NOT_FOUND', `Dish ${item.dish_id} not found.`, 404);
      }
      assertDishSafeForUser(user, dish);
    }

    const marked = await this.store.markConfirmationUsed(conf.confirmation_id);
    if (!marked) {
      throw new GuardrailError(
        'CONFIRMATION_ALREADY_USED',
        'This confirmation_id has already been consumed.',
        409,
      );
    }

    const now = new Date().toISOString();
    const order: Order = {
      id: `ord_${randomUUID().slice(0, 8)}`,
      user_id: user.id,
      restaurant_id: conf.restaurant_id,
      restaurant_name: conf.restaurant_name,
      items: conf.items,
      subtotal: conf.subtotal,
      delivery_fee: conf.delivery_fee,
      total: conf.total,
      status: 'PLACED',
      delivery_address: conf.delivery_address,
      delivery_eta_minutes: conf.delivery_eta_minutes,
      confirmation_id: conf.confirmation_id,
      ...(conf.notes ? { notes: conf.notes } : {}),
      timeline: [{ status: 'PLACED', at: now, note: 'Order placed and sent to restaurant' }],
      created_at: now,
      updated_at: now,
    };

    await this.store.createOrder(order);
    await this.store.clearCart(user.id);
    this.simulator.emitUpdate(order);
    this.simulator.scheduleNextTransition(order.id);
    return order;
  }

  async trackOrder(user: User, orderId?: string): Promise<Order> {
    let order: Order | null = null;
    if (orderId) {
      order = await this.store.getOrderById(orderId);
      if (!order) {
        throw new GuardrailError('NOT_FOUND', `Order ${orderId} not found.`, 404);
      }
      if (order.user_id !== user.id) {
        throw new GuardrailError('FORBIDDEN', 'You do not have access to this order.', 403);
      }
    } else {
      const orders = await this.store.listOrdersByUser(user.id);
      if (orders.length === 0) {
        throw new GuardrailError('NOT_FOUND', 'You have no orders yet.', 404);
      }
      order = orders[0];
    }
    return order;
  }

  async listOrders(user: User): Promise<Order[]> {
    return this.store.listOrdersByUser(user.id);
  }

  async cancelOrder(user: User, orderId: string, reason?: string): Promise<Order> {
    const order = await this.store.getOrderById(orderId);
    if (!order) {
      throw new GuardrailError('NOT_FOUND', `Order ${orderId} not found.`, 404);
    }
    if (order.user_id !== user.id) {
      throw new GuardrailError('FORBIDDEN', 'You do not have access to this order.', 403);
    }
    if (order.status === 'DELIVERED') {
      throw new GuardrailError('CANNOT_CANCEL', 'Delivered orders cannot be cancelled.', 400);
    }
    if (order.status === 'CANCELLED') {
      throw new GuardrailError('ALREADY_CANCELLED', 'Order is already cancelled.', 400);
    }

    this.simulator.clearTimer(order.id);
    const now = new Date().toISOString();
    const updated: Order = {
      ...order,
      status: 'CANCELLED',
      cancelled_reason: reason?.trim() || 'Cancelled by customer',
      updated_at: now,
      timeline: [
        ...order.timeline,
        {
          status: 'CANCELLED',
          at: now,
          note: reason?.trim() ? `Cancelled: ${reason.trim()}` : 'Cancelled by customer',
        },
      ],
    };
    await this.store.updateOrder(updated);
    this.simulator.emitUpdate(updated);
    return updated;
  }
}
