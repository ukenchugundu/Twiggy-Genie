import { Router } from 'express';
import { z } from 'zod';
import {
  type AuthenticatedRequest,
  AuthService,
  createAuthMiddleware,
} from '../services/auth.js';
import { CrmService, DELIVERY_POLICY_FAQ } from '../services/crm.js';
import { GuardrailError } from '../services/guardrails.js';

const CreateTicketSchema = z.object({
  category: z.enum([
    'late_delivery',
    'missing_item',
    'wrong_item',
    'quality_packaging',
    'allergen_safety',
    'refund_billing',
    'delivery_instruction',
    'general_feedback',
  ]),
  subject: z.string().min(2).max(120),
  description: z.string().min(2).max(500),
  order_id: z.string().optional(),
});

export function createCrmRouter(authService: AuthService, crm: CrmService): Router {
  const router = Router();
  const requireAuth = createAuthMiddleware(authService);

  router.get('/faq', (req, res) => {
    const topic = typeof req.query.topic === 'string' ? req.query.topic.trim().toLowerCase() : '';
    if (topic && topic in DELIVERY_POLICY_FAQ) {
      res.json({ topic, answer: DELIVERY_POLICY_FAQ[topic], policies: DELIVERY_POLICY_FAQ });
      return;
    }
    res.json({ policies: DELIVERY_POLICY_FAQ });
  });

  router.get('/summary', requireAuth, async (req: AuthenticatedRequest, res) => {
    try {
      const summary = await crm.getCustomerSummary(req.user!);
      res.json(summary);
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Failed to load CRM summary';
      res.status(500).json({ error: msg });
    }
  });

  router.get('/tickets', requireAuth, async (req: AuthenticatedRequest, res) => {
    try {
      const tickets = await crm.listTickets(req.user!);
      res.json({ tickets });
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Failed to load tickets';
      res.status(500).json({ error: msg });
    }
  });

  router.post('/tickets', requireAuth, async (req: AuthenticatedRequest, res) => {
    const parsed = CreateTicketSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Invalid ticket payload', details: parsed.error.flatten() });
      return;
    }
    try {
      const ticket = await crm.createSupportTicket(req.user!, parsed.data);
      res.status(201).json(ticket);
    } catch (err) {
      if (err instanceof GuardrailError) {
        res.status(err.statusCode).json({ error_code: err.code, error: err.message });
        return;
      }
      const msg = err instanceof Error ? err.message : 'Failed to create ticket';
      res.status(500).json({ error: msg });
    }
  });

  router.get('/receipt', requireAuth, async (req: AuthenticatedRequest, res) => {
    try {
      const orderId = typeof req.query.order_id === 'string' ? req.query.order_id : undefined;
      const receipt = await crm.getOrderReceipt(req.user!, orderId);
      res.json(receipt);
    } catch (err) {
      if (err instanceof GuardrailError) {
        res.status(err.statusCode).json({ error_code: err.code, error: err.message });
        return;
      }
      const msg = err instanceof Error ? err.message : 'Failed to load receipt';
      res.status(500).json({ error: msg });
    }
  });

  return router;
}
