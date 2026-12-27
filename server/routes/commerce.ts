import { Router } from 'express';
import { z } from 'zod';
import type { User } from '../../shared/types.js';
import type { Store } from '../db/store.js';
import {
  type AuthenticatedRequest,
  AuthService,
  createAuthMiddleware,
} from '../services/auth.js';
import type { CommerceService } from '../services/commerce.js';
import { GuardrailError } from '../services/guardrails.js';
import { getContextualMealSuggestions, getUserPreferenceMemory } from '../services/memory.js';
import type { OrderSimulator } from '../services/orderSimulator.js';
import { resolveCityInfo } from '../utils/geo.js';

function guestUserForCity(city?: string): User {
  const c = resolveCityInfo(city);
  return {
    id: 'guest',
    email: 'guest@twiggy.local',
    password_hash: '',
    name: 'Guest',
    address: c.defaultAddress,
    city: c.city,
    lat: c.lat,
    lng: c.lng,
    diet: 'nonveg',
    allergens: [],
    budget: 1000,
    is_eval: false,
    created_at: new Date().toISOString(),
  };
}

function handleRouteError(res: { status: (code: number) => { json: (body: unknown) => void } }, err: unknown) {
  if (err instanceof GuardrailError) {
    res.status(err.statusCode).json({
      error_code: err.code,
      error: err.message,
      details: err.details,
    });
    return;
  }
  const msg = err instanceof Error ? err.message : 'Internal server error';
  res.status(500).json({ error: msg });
}

export function createCommerceRouter(
  store: Store,
  authService: AuthService,
  commerce: CommerceService,
  simulator: OrderSimulator,
): Router {
  const router = Router();
  const requireAuth = createAuthMiddleware(authService);

  router.get('/restaurants', async (req, res) => {
    try {
      const authUser = await authService.authenticateBearer(req.headers.authorization);
      const guest = guestUserForCity(typeof req.query.city === 'string' ? req.query.city : undefined);
      const queryLat = typeof req.query.lat === 'string' ? Number(req.query.lat) : NaN;
      const queryLng = typeof req.query.lng === 'string' ? Number(req.query.lng) : NaN;
      const user = authUser
        ? {
            ...authUser,
            ...(Number.isFinite(queryLat) && Number.isFinite(queryLng)
              ? { lat: queryLat, lng: queryLng }
              : {}),
          }
        : {
            ...guest,
            ...(Number.isFinite(queryLat) && Number.isFinite(queryLng)
              ? { lat: queryLat, lng: queryLng }
              : {}),
          };
      const num = (v: unknown) => (typeof v === 'string' && v !== '' ? Number(v) : undefined);
      const bool = (v: unknown) => (v === 'true' ? true : v === 'false' ? false : undefined);
      const result = await commerce.searchRestaurants(user, {
        city: typeof req.query.city === 'string' ? req.query.city : undefined,
        cuisine: typeof req.query.cuisine === 'string' ? req.query.cuisine : undefined,
        query: typeof req.query.query === 'string' ? req.query.query : undefined,
        max_price: num(req.query.max_price),
        max_eta: num(req.query.max_eta),
        min_rating: num(req.query.min_rating),
        spice_level_min: num(req.query.spice_level_min),
        spice_level_max: num(req.query.spice_level_max),
        open_only: bool(req.query.open_only),
        veg_only: bool(req.query.veg_only),
        jain_only: bool(req.query.jain_only),
        limit: num(req.query.limit),
      });
      res.json(result);
    } catch (err) {
      handleRouteError(res, err);
    }
  });

  router.get('/restaurants/:id/menu', async (req, res) => {
    try {
      const authUser = await authService.authenticateBearer(req.headers.authorization);
      const user = authUser ?? guestUserForCity();
      const num = (v: unknown) => (typeof v === 'string' && v !== '' ? Number(v) : undefined);
      const result = await commerce.getMenu(user, {
        restaurant_id: Array.isArray(req.params.id) ? req.params.id[0] : req.params.id,
        query: typeof req.query.query === 'string' ? req.query.query : undefined,
        max_price: num(req.query.max_price),
        max_eta: num(req.query.max_eta),
        spice_level_min: num(req.query.spice_level_min),
        spice_level_max: num(req.query.spice_level_max),
        safe_only: req.query.safe_only === 'true',
      });
      res.json(result);
    } catch (err) {
      handleRouteError(res, err);
    }
  });

  router.get('/cart', requireAuth, async (req: AuthenticatedRequest, res) => {
    try {
      const cart = await commerce.viewCart(req.user!);
      res.json(cart);
    } catch (err) {
      handleRouteError(res, err);
    }
  });

  const CartModSchema = z.object({
    dish_id: z.string().min(1),
    quantity: z.number().int().min(0).max(50).optional(),
    mode: z.enum(['add', 'set', 'remove']).optional(),
    clear_existing: z.boolean().optional(),
  });

  router.post('/cart/items', requireAuth, async (req: AuthenticatedRequest, res) => {
    const parsed = CartModSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Invalid cart item payload', details: parsed.error.flatten() });
      return;
    }
    try {
      const cart = await commerce.addToCart(req.user!, parsed.data);
      res.json(cart);
    } catch (err) {
      handleRouteError(res, err);
    }
  });

  router.delete('/cart', requireAuth, async (req: AuthenticatedRequest, res) => {
    try {
      const cart = await commerce.clearCart(req.user!);
      res.json(cart);
    } catch (err) {
      handleRouteError(res, err);
    }
  });

  router.post('/orders/preview', requireAuth, async (req: AuthenticatedRequest, res) => {
    try {
      const body = (req.body ?? {}) as { delivery_address?: string; notes?: string };
      const preview = await commerce.previewOrder(req.user!, body);
      res.json(preview);
    } catch (err) {
      handleRouteError(res, err);
    }
  });

  router.post('/orders', requireAuth, async (req: AuthenticatedRequest, res) => {
    try {
      const body = (req.body ?? {}) as { confirmation_id?: string; confirm_high_value?: boolean };
      const order = await commerce.placeOrder(req.user!, {
        confirmation_id: body.confirmation_id ?? '',
        confirm_high_value: body.confirm_high_value,
      });
      res.status(201).json(order);
    } catch (err) {
      handleRouteError(res, err);
    }
  });

  router.get('/orders/stream', requireAuth, (req: AuthenticatedRequest, res) => {
    res.setHeader('Content-Type', 'text/event-stream');
    res.setHeader('Cache-Control', 'no-cache, no-transform');
    res.setHeader('Connection', 'keep-alive');
    res.flushHeaders?.();

    const userId = req.user!.id;
    const unsubscribe = simulator.onOrderUpdate((order) => {
      if (order.user_id !== userId) return;
      res.write(`event: order_update\ndata: ${JSON.stringify(order)}\n\n`);
    });

    const keepAlive = setInterval(() => {
      res.write(': ping\n\n');
    }, 15000);

    req.on('close', () => {
      clearInterval(keepAlive);
      unsubscribe();
    });
  });

  router.get('/orders', requireAuth, async (req: AuthenticatedRequest, res) => {
    try {
      const orders = await commerce.listOrders(req.user!);
      res.json({ orders });
    } catch (err) {
      handleRouteError(res, err);
    }
  });

  router.get('/orders/:id', requireAuth, async (req: AuthenticatedRequest, res) => {
    try {
      const orderId = Array.isArray(req.params.id) ? req.params.id[0] : req.params.id;
      const order = await commerce.trackOrder(req.user!, orderId);
      res.json(order);
    } catch (err) {
      handleRouteError(res, err);
    }
  });

  router.get('/orders/:id/stream', requireAuth, async (req: AuthenticatedRequest, res) => {
    try {
      const orderId = Array.isArray(req.params.id) ? req.params.id[0] : req.params.id;
      const order = await commerce.trackOrder(req.user!, orderId);
      res.setHeader('Content-Type', 'text/event-stream');
      res.setHeader('Cache-Control', 'no-cache, no-transform');
      res.setHeader('Connection', 'keep-alive');
      res.flushHeaders?.();

      res.write(`event: order_update\ndata: ${JSON.stringify(order)}\n\n`);

      const unsubscribe = simulator.onOrderUpdate((updated) => {
        if (updated.id !== order.id || updated.user_id !== req.user!.id) return;
        res.write(`event: order_update\ndata: ${JSON.stringify(updated)}\n\n`);
      });

      const keepAlive = setInterval(() => {
        res.write(': ping\n\n');
      }, 15000);

      req.on('close', () => {
        clearInterval(keepAlive);
        unsubscribe();
      });
    } catch (err) {
      handleRouteError(res, err);
    }
  });

  router.post('/orders/:id/cancel', requireAuth, async (req: AuthenticatedRequest, res) => {
    try {
      const orderId = Array.isArray(req.params.id) ? req.params.id[0] : req.params.id;
      const reason = typeof req.body?.reason === 'string' ? req.body.reason : undefined;
      const order = await commerce.cancelOrder(req.user!, orderId, reason);
      res.json(order);
    } catch (err) {
      handleRouteError(res, err);
    }
  });

  router.get('/suggestions', requireAuth, async (req: AuthenticatedRequest, res) => {
    try {
      const weather = typeof req.query.weather === 'string' ? req.query.weather : undefined;
      const [memory, context] = await Promise.all([
        getUserPreferenceMemory(store, req.user!.id),
        getContextualMealSuggestions(req.user!.city, weather, req.user!.lat, req.user!.lng),
      ]);
      res.json({ context, memory });
    } catch (err) {
      handleRouteError(res, err);
    }
  });

  router.get('/weather', async (req, res) => {
    try {
      const authUser = await authService.authenticateBearer(req.headers.authorization);
      const city = typeof req.query.city === 'string' ? req.query.city : authUser?.city;
      const weather = typeof req.query.weather === 'string' ? req.query.weather : 'auto';
      const queryLat = typeof req.query.lat === 'string' ? Number(req.query.lat) : NaN;
      const queryLng = typeof req.query.lng === 'string' ? Number(req.query.lng) : NaN;
      const coords = resolveCityInfo(city);
      const lat = Number.isFinite(queryLat)
        ? queryLat
        : authUser && !req.query.city
          ? authUser.lat
          : coords.lat;
      const lng = Number.isFinite(queryLng)
        ? queryLng
        : authUser && !req.query.city
          ? authUser.lng
          : coords.lng;
      const context = await getContextualMealSuggestions(
        coords.city,
        weather,
        lat,
        lng,
      );
      res.json(context);
    } catch (err) {
      handleRouteError(res, err);
    }
  });

  return router;
}
