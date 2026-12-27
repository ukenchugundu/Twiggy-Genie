import { Router } from 'express';
import { z } from 'zod';
import type { GenieAgent } from '../agent/genie.js';
import type { Store } from '../db/store.js';
import {
  type AuthenticatedRequest,
  AuthService,
  createAuthMiddleware,
} from '../services/auth.js';

const ChatRequestSchema = z.object({
  message: z.string().min(1),
  session_id: z.string().optional(),
  weather: z.string().optional(),
  stream: z.boolean().optional(),
});

export function createChatRouter(
  store: Store,
  authService: AuthService,
  genie: GenieAgent,
): Router {
  const router = Router();
  const requireAuth = createAuthMiddleware(authService);

  router.get('/sessions', requireAuth, async (req: AuthenticatedRequest, res) => {
    const sessions = await store.listChatSessions(req.user!.id);
    res.json({
      sessions: sessions.map((s) => ({
        id: s.id,
        title: s.title,
        updated_at: s.updated_at,
        message_count: s.messages.length,
      })),
    });
  });

  router.get('/sessions/:id', requireAuth, async (req: AuthenticatedRequest, res) => {
    const sessionId = Array.isArray(req.params.id) ? req.params.id[0] : req.params.id;
    const session = await store.getChatSession(sessionId, req.user!.id);
    if (!session) {
      res.status(404).json({ error: 'Chat session not found' });
      return;
    }
    res.json(session);
  });

  router.post('/', requireAuth, async (req: AuthenticatedRequest, res) => {
    const parsed = ChatRequestSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Invalid chat request', details: parsed.error.flatten() });
      return;
    }

    const shouldStream = parsed.data.stream !== false && req.query.stream !== 'false';
    if (!shouldStream) {
      try {
        const result = await genie.runTurn({
          user: req.user!,
          userToken: req.authToken!,
          sessionId: parsed.data.session_id,
          message: parsed.data.message,
          weather: parsed.data.weather,
        });
        res.json(result);
      } catch (err) {
        res.status(500).json({
          error: err instanceof Error ? err.message : 'Agent error',
        });
      }
      return;
    }

    res.setHeader('Content-Type', 'text/event-stream');
    res.setHeader('Cache-Control', 'no-cache, no-transform');
    res.setHeader('Connection', 'keep-alive');
    res.flushHeaders?.();

    const sendSse = (eventName: string, payload: unknown) => {
      res.write(`event: ${eventName}\ndata: ${JSON.stringify(payload)}\n\n`);
    };

    try {
      await genie.runTurn({
        user: req.user!,
        userToken: req.authToken!,
        sessionId: parsed.data.session_id,
        message: parsed.data.message,
        weather: parsed.data.weather,
        onEvent: (ev) => sendSse(ev.type, ev),
      });
    } catch (err) {
      sendSse('error', {
        type: 'error',
        message: err instanceof Error ? err.message : 'Genie stream failed',
      });
    } finally {
      res.end();
    }
  });

  return router;
}
