import { randomUUID } from 'node:crypto';
import type { GroupOrder, User } from '../../shared/types.js';
import type { Store } from '../db/store.js';
import type { CartSummary, CommerceService } from './commerce.js';
import { GuardrailError, assertRestaurantOpen } from './guardrails.js';

export async function createGroupOrderRoom(
  store: Store,
  user: User,
  restaurantIdInput?: string,
): Promise<GroupOrder> {
  const restaurantId =
    typeof restaurantIdInput === 'string' && restaurantIdInput.trim()
      ? restaurantIdInput.trim()
      : null;

  let restaurantName: string | null = null;
  if (restaurantId) {
    const rest = await store.getRestaurantById(restaurantId);
    if (!rest) {
      throw new GuardrailError('NOT_FOUND', `Restaurant ${restaurantId} not found.`, 404);
    }
    assertRestaurantOpen(rest);
    restaurantName = rest.name;
  }

  const now = new Date();
  const group: GroupOrder = {
    code: `GRP-${randomUUID().slice(0, 6).toUpperCase()}`,
    host_user_id: user.id,
    host_name: user.name,
    city: user.city,
    restaurant_id: restaurantId,
    restaurant_name: restaurantName,
    status: 'OPEN',
    participants: [],
    created_at: now.toISOString(),
    expires_at: new Date(now.getTime() + 4 * 60 * 60 * 1000).toISOString(),
  };

  return store.createGroupOrder(group);
}

export async function importGroupOrderToCart(
  store: Store,
  commerce: CommerceService,
  user: User,
  codeInput: string,
): Promise<{
  group: GroupOrder;
  cart: CartSummary;
  skipped: Array<{ dish_id: string; reason: string }>;
}> {
  const code = codeInput.trim().toUpperCase();
  const group = await store.getGroupOrder(code);
  if (!group) {
    throw new GuardrailError('NOT_FOUND', `Group order room "${code}" not found.`, 404);
  }
  if (group.host_user_id !== user.id) {
    throw new GuardrailError(
      'FORBIDDEN',
      'Only the host can import this group basket to cart.',
      403,
    );
  }

  const allItems = group.participants.flatMap((p) => p.items);
  if (allItems.length === 0) {
    throw new GuardrailError('EMPTY_GROUP_BASKET', 'Group basket is empty.', 400);
  }

  const aggregated = new Map<string, number>();
  for (const item of allItems) {
    aggregated.set(item.dish_id, (aggregated.get(item.dish_id) ?? 0) + item.quantity);
  }

  const skipped: Array<{ dish_id: string; reason: string }> = [];
  let cleared = false;
  for (const [dish_id, quantity] of aggregated.entries()) {
    try {
      await commerce.addToCart(user, {
        dish_id,
        quantity,
        mode: 'add',
        clear_existing: !cleared,
      });
      cleared = true;
    } catch (err) {
      skipped.push({
        dish_id,
        reason: err instanceof Error ? err.message : 'Blocked by user guardrails',
      });
    }
  }

  const cart = await commerce.viewCart(user);
  return { group, cart, skipped };
}
