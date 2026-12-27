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
import { createGroupOrderRoom, importGroupOrderToCart } from '../services/groupOrders.js';
import { GuardrailError, assertRestaurantOpen } from '../services/guardrails.js';

export function createGroupOrdersRouter(
  store: Store,
  authService: AuthService,
  commerce: CommerceService,
): Router {
  const router = Router();
  const requireAuth = createAuthMiddleware(authService);

  router.post('/', requireAuth, async (req: AuthenticatedRequest, res) => {
    try {
      const restaurantId =
        typeof req.body?.restaurant_id === 'string' ? req.body.restaurant_id : undefined;
      const group = await createGroupOrderRoom(store, req.user!, restaurantId);
      res.status(201).json(group);
    } catch (err) {
      if (err instanceof GuardrailError) {
        res.status(err.statusCode).json({ error_code: err.code, error: err.message });
        return;
      }
      const msg = err instanceof Error ? err.message : 'Failed to create group order';
      res.status(500).json({ error: msg });
    }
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
    try {
      const { cart, skipped } = await importGroupOrderToCart(
        store,
        commerce,
        req.user!,
        String(req.params.code),
      );
      res.json({ cart, skipped });
    } catch (err) {
      if (err instanceof GuardrailError) {
        res.status(err.statusCode).json({ error_code: err.code, error: err.message });
        return;
      }
      const msg = err instanceof Error ? err.message : 'Failed to import group order';
      res.status(500).json({ error: msg });
    }
  });

  return router;
}
