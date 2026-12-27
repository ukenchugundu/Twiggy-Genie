import { randomUUID } from 'node:crypto';
import { Router } from 'express';
import { z } from 'zod';
import type { GroupOrder } from '../../shared/types.js';
import type { Store } from '../db/store.js';
import {
  type AuthenticatedRequest,
  AuthService,
  createAuthMiddleware,
} from '../services/auth.js';
import type { CommerceService } from '../services/commerce.js';
import { GuardrailError, assertRestaurantOpen } from '../services/guardrails.js';

export function createGroupOrdersRouter(
  store: Store,
  authService: AuthService,
  commerce: CommerceService,
): Router {
  const router = Router();
  const requireAuth = createAuthMiddleware(authService);

  router.post('/', requireAuth, async (req: AuthenticatedRequest, res) => {
    const code = `GRP-${randomUUID().slice(0, 6).toUpperCase()}`;
    const restaurantId =
      typeof req.body?.restaurant_id === 'string' && req.body.restaurant_id.trim()
        ? req.body.restaurant_id.trim()
        : null;

    let restaurantName: string | null = null;
    if (restaurantId) {
      const rest = await store.getRestaurantById(restaurantId);
      if (!rest) {
        res.status(404).json({ error: `Restaurant ${restaurantId} not found.` });
        return;
      }
      if (!rest.is_open) {
        res.status(400).json({ error: `Restaurant "${rest.name}" is closed.` });
        return;
      }
      restaurantName = rest.name;
    }

    const now = new Date();
    const group: GroupOrder = {
      code,
      host_user_id: req.user!.id,
      host_name: req.user!.name,
      city: req.user!.city,
      restaurant_id: restaurantId,
      restaurant_name: restaurantName,
      status: 'OPEN',
      participants: [],
      created_at: now.toISOString(),
      expires_at: new Date(now.getTime() + 4 * 60 * 60 * 1000).toISOString(),
    };
    await store.createGroupOrder(group);
    res.status(201).json(group);
  });

  router.get('/:code', async (req, res) => {
    const group = await store.getGroupOrder(String(req.params.code).toUpperCase());
    if (!group) {
      res.status(404).json({ error: 'Group order room not found.' });
      return;
    }
    res.json(group);
  });

  const AddParticipantItemSchema = z.object({
    participant_name: z.string().min(1).max(40),
    dish_id: z.string().min(1),
    quantity: z.number().int().min(1).max(20).default(1),
  });

  router.post('/:code/items', async (req, res) => {
    const parsed = AddParticipantItemSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Invalid group item payload', details: parsed.error.flatten() });
      return;
    }

    const group = await store.getGroupOrder(String(req.params.code).toUpperCase());
    if (!group) {
      res.status(404).json({ error: 'Group order room not found.' });
      return;
    }
    if (group.status !== 'OPEN') {
      res.status(400).json({ error: `Group order is ${group.status} and no longer accepts items.` });
      return;
    }

    const dish = await store.getDishById(parsed.data.dish_id);
    if (!dish) {
      res.status(404).json({ error: `Dish ${parsed.data.dish_id} not found.` });
      return;
    }
    const rest = await store.getRestaurantById(dish.restaurant_id);
    if (!rest) {
      res.status(404).json({ error: `Restaurant ${dish.restaurant_id} not found.` });
      return;
    }
    try {
      assertRestaurantOpen(rest);
    } catch (err) {
      if (err instanceof GuardrailError) {
        res.status(400).json({ error_code: err.code, error: err.message });
        return;
      }
      throw err;
    }

    if (group.restaurant_id && group.restaurant_id !== rest.id) {
      res.status(409).json({
        error: `This group order is locked to "${group.restaurant_name}" (${group.restaurant_id}).`,
      });
      return;
    }

    if (!group.restaurant_id) {
      group.restaurant_id = rest.id;
      group.restaurant_name = rest.name;
    }

    const pName = parsed.data.participant_name.trim();
    let participant = group.participants.find(
      (p) => p.name.toLowerCase() === pName.toLowerCase(),
    );
    if (!participant) {
      participant = {
        id: `gp_${randomUUID().slice(0, 6)}`,
        name: pName,
        items: [],
        added_at: new Date().toISOString(),
      };
      group.participants.push(participant);
    }

    const existingItem = participant.items.find((i) => i.dish_id === dish.id);
    if (existingItem) {
      existingItem.quantity += parsed.data.quantity;
    } else {
      participant.items.push({
        dish_id: dish.id,
        restaurant_id: rest.id,
        dish_name: dish.name,
        restaurant_name: rest.name,
        quantity: parsed.data.quantity,
        unit_price: dish.price,
        veg_type: dish.veg_type,
        jain_friendly: dish.jain_friendly,
        spice_level: dish.spice_level,
        allergens: dish.allergens,
        prep_minutes: dish.prep_minutes,
      });
    }

    await store.saveGroupOrder(group);
    res.json(group);
  });

  router.post('/:code/import-to-cart', requireAuth, async (req: AuthenticatedRequest, res) => {
    const group = await store.getGroupOrder(String(req.params.code).toUpperCase());
    if (!group) {
      res.status(404).json({ error: 'Group order room not found.' });
      return;
    }
    if (group.host_user_id !== req.user!.id) {
      res.status(403).json({ error: 'Only the host can import this group basket to cart.' });
      return;
    }
    const allItems = group.participants.flatMap((p) => p.items);
    if (allItems.length === 0) {
      res.status(400).json({ error: 'Group basket is empty.' });
      return;
    }

    const aggregated = new Map<string, number>();
    for (const item of allItems) {
      aggregated.set(item.dish_id, (aggregated.get(item.dish_id) ?? 0) + item.quantity);
    }

    const skipped: Array<{ dish_id: string; reason: string }> = [];
    let cleared = false;
    for (const [dish_id, quantity] of aggregated.entries()) {
      try {
        await commerce.addToCart(req.user!, {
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

    const cart = await commerce.viewCart(req.user!);
    res.json({ cart, skipped });
  });

  return router;
}
