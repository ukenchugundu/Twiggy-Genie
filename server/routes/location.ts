import { Router } from 'express';
import {
  computeDeliveryRoute,
  getCityHubs,
  reverseGeocode,
  searchLocations,
} from '../services/location.js';

function parseCoord(raw: unknown, min: number, max: number): number | null {
  if (typeof raw !== 'string' || raw.trim() === '') return null;
  const num = Number(raw);
  if (!Number.isFinite(num) || num < min || num > max) return null;
  return num;
}

export function createLocationRouter(): Router {
  const router = Router();

  router.get('/hubs', (req, res) => {
    const city = typeof req.query.city === 'string' ? req.query.city : undefined;
    res.json({ hubs: getCityHubs(city) });
  });

  router.get('/search', async (req, res) => {
    const q = typeof req.query.q === 'string' ? req.query.q : '';
    const city = typeof req.query.city === 'string' ? req.query.city : undefined;
    const limitRaw = typeof req.query.limit === 'string' ? Number(req.query.limit) : 6;
    const limit = Number.isFinite(limitRaw) ? Math.min(Math.max(limitRaw, 1), 12) : 6;
    const results = await searchLocations(q, city, limit);
    res.json({ query: q, results });
  });

  router.get('/reverse', async (req, res) => {
    const lat = parseCoord(req.query.lat, -90, 90);
    const lng = parseCoord(req.query.lng, -180, 180);
    if (lat === null || lng === null) {
      res.status(400).json({ error: 'Valid lat [-90..90] and lng [-180..180] are required.' });
      return;
    }
    const result = await reverseGeocode(lat, lng);
    res.json(result);
  });

  router.get('/route', async (req, res) => {
    const fromLat = parseCoord(req.query.fromLat, -90, 90);
    const fromLng = parseCoord(req.query.fromLng, -180, 180);
    const toLat = parseCoord(req.query.toLat, -90, 90);
    const toLng = parseCoord(req.query.toLng, -180, 180);
    if (fromLat === null || fromLng === null || toLat === null || toLng === null) {
      res
        .status(400)
        .json({ error: 'Valid fromLat, fromLng, toLat, and toLng coordinates are required.' });
      return;
    }
    const result = await computeDeliveryRoute(fromLat, fromLng, toLat, toLng);
    res.json(result);
  });

  return router;
}
