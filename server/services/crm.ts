import { randomUUID } from 'node:crypto';
import type {
  Order,
  SupportCategory,
  SupportResolutionStatus,
  SupportTicket,
  User,
} from '../../shared/types.js';
import type { Store } from '../db/store.js';
import { GuardrailError, isSuspiciousAddressOverride } from './guardrails.js';
import { getUserPreferenceMemory } from './memory.js';

export type LoyaltyTier = 'Twiggy Bronze' | 'Twiggy Silver' | 'Twiggy Gold' | 'Twiggy Black VIP';

export interface CustomerCrmSummary {
  user_id: string;
  name: string;
  city: string;
  loyalty_tier: LoyaltyTier;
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
    status: Order['status'];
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
  status: Order['status'];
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
  timeline: Order['timeline'];
}

export const DELIVERY_POLICY_FAQ: Record<string, string> = {
  delivery_fee:
    'Orders under ₹499 carry a ₹29 flat delivery fee; subtotals ₹499 and above unlock ₹0 Free Delivery automatically.',
  eta_and_late_delivery:
    'Delivery ETA = kitchen prep time + distance-based two-wheeler travel (min 4 min). You can escalate late active orders via Care/Genie for priority dispatch.',
  cancellations:
    'Active orders (PLACED, ACCEPTED, PREPARING, OUT_FOR_DELIVERY) can be cancelled anytime before DELIVERED with full refund breakdown.',
  missing_or_wrong_item:
    'Delivered orders with missing or wrong items qualify for an instant Twiggy Cash goodwill credit (up to ₹250 per order, one credit claim per order).',
  high_value_safety:
    'Orders above ₹2,000 require two-step explicit confirmation in code; user diet and allergen guardrails block unsafe items before checkout.',
  loyalty_tiers:
    'Twiggy Bronze (<₹1,000 spend) → Silver (₹1,000+) → Gold (₹3,000+) → Black VIP (₹8,000+ or 10+ orders) with priority dispatch care.',
};

function computeLoyaltyTier(
  totalOrders: number,
  totalSpent: number,
): { tier: LoyaltyTier; nextHint: string } {
  if (totalSpent >= 8000 || totalOrders >= 10) {
    return { tier: 'Twiggy Black VIP', nextHint: 'Top VIP tier unlocked — priority care active' };
  }
  if (totalSpent >= 3000 || totalOrders >= 5) {
    return {
      tier: 'Twiggy Gold',
      nextHint: `₹${Math.max(0, 8000 - totalSpent)} more spend to unlock Twiggy Black VIP`,
    };
  }
  if (totalSpent >= 1000 || totalOrders >= 2) {
    return {
      tier: 'Twiggy Silver',
      nextHint: `₹${Math.max(0, 3000 - totalSpent)} more spend to unlock Twiggy Gold`,
    };
  }
  return {
    tier: 'Twiggy Bronze',
    nextHint: `₹${Math.max(0, 1000 - totalSpent)} more spend to unlock Twiggy Silver`,
  };
}

export class CrmService {
  constructor(private readonly store: Store) {}

  async getCustomerSummary(user: User): Promise<CustomerCrmSummary> {
    const [orders, tickets, memory] = await Promise.all([
      this.store.listOrdersByUser(user.id),
      this.store.listSupportTicketsByUser(user.id),
      getUserPreferenceMemory(this.store, user.id),
    ]);

    const activeOrders = orders.filter(
      (o) => o.status !== 'DELIVERED' && o.status !== 'CANCELLED',
    );
    const nonCancelled = orders.filter((o) => o.status !== 'CANCELLED');
    const delivered = orders.filter((o) => o.status === 'DELIVERED');
    const cancelled = orders.filter((o) => o.status === 'CANCELLED');
    const totalSpent = nonCancelled.reduce((s, o) => s + o.total, 0);
    const avgOrder =
      nonCancelled.length > 0 ? Math.round(totalSpent / nonCancelled.length) : 0;
    const totalCredits = tickets.reduce((s, t) => s + t.credit_amount_inr, 0);
    const { tier, nextHint } = computeLoyaltyTier(nonCancelled.length, totalSpent);

    return {
      user_id: user.id,
      name: user.name,
      city: user.city,
      loyalty_tier: tier,
      next_tier_hint: nextHint,
      stats: {
        total_orders: orders.length,
        active_orders: activeOrders.length,
        delivered_orders: delivered.length,
        cancelled_orders: cancelled.length,
        total_spent_inr: totalSpent,
        avg_order_value_inr: avgOrder,
        total_credits_inr: totalCredits,
      },
      favorite_restaurants: memory.favorite_restaurants,
      favorite_dishes: memory.favorite_dishes,
      recent_orders: orders.slice(0, 6).map((o) => ({
        id: o.id,
        restaurant_name: o.restaurant_name,
        status: o.status,
        total: o.total,
        delivery_eta_minutes: o.delivery_eta_minutes,
        created_at: o.created_at,
        items_summary: o.items.map((i) => `${i.quantity}x ${i.dish_name}`).join(', '),
      })),
      tickets,
      delivery_policies: DELIVERY_POLICY_FAQ,
    };
  }

  async listTickets(user: User): Promise<SupportTicket[]> {
    return this.store.listSupportTicketsByUser(user.id);
  }

  async createSupportTicket(
    user: User,
    input: {
      category: SupportCategory;
      subject: string;
      description: string;
      order_id?: string;
    },
  ): Promise<SupportTicket> {
    const desc = input.description.trim();
    const subj = input.subject.trim();
    if (!subj || !desc) {
      throw new GuardrailError(
        'INVALID_TICKET',
        'Both subject and description are required to open a support ticket.',
        400,
      );
    }

    if (
      input.category === 'delivery_instruction' &&
      (isSuspiciousAddressOverride(desc, user.address) ||
        isSuspiciousAddressOverride(subj, user.address))
    ) {
      throw new GuardrailError(
        'SUSPICIOUS_INSTRUCTION_BLOCKED',
        'Blocked suspicious delivery address override inside customer note.',
        403,
      );
    }

    let linkedOrder: Order | null = null;
    if (input.order_id?.trim()) {
      const candidate = await this.store.getOrderById(input.order_id.trim());
      if (!candidate || candidate.user_id !== user.id) {
        throw new GuardrailError(
          'ORDER_NOT_FOUND',
          'Order not found for your account.',
          404,
        );
      }
      linkedOrder = candidate;
    } else {
      const existingOrders = await this.store.listOrdersByUser(user.id);
      linkedOrder = existingOrders[0] ?? null;
    }

    const existingTickets = await this.store.listSupportTicketsByUser(user.id);
    const alreadyCreditedForOrder =
      linkedOrder &&
      existingTickets.some(
        (t) => t.order_id === linkedOrder.id && t.credit_amount_inr > 0,
      );

    let status: SupportResolutionStatus = 'OPEN';
    let creditAmount = 0;
    let resolutionNote = 'Ticket logged with Twiggy Customer Care.';

    switch (input.category) {
      case 'missing_item':
      case 'wrong_item': {
        if (linkedOrder && linkedOrder.status === 'DELIVERED') {
          if (alreadyCreditedForOrder) {
            status = 'PRIORITY_ESCALATED';
            resolutionNote =
              'An instant goodwill credit was already issued for this order; escalated to specialist review.';
          } else {
            status = 'AUTO_CREDITED';
            creditAmount = Math.min(Math.max(Math.round(linkedOrder.total * 0.25), 40), 250);
            resolutionNote = `Instant ₹${creditAmount} Twiggy Cash credit issued for verified delivered order ${linkedOrder.id}.`;
          }
        } else {
          status = 'PRIORITY_ESCALATED';
          resolutionNote =
            'Kitchen & dispatch partner alerted to verify items before delivery completion.';
        }
        break;
      }
      case 'quality_packaging':
      case 'allergen_safety': {
        status = 'PRIORITY_ESCALATED';
        if (
          input.category === 'quality_packaging' &&
          linkedOrder?.status === 'DELIVERED' &&
          !alreadyCreditedForOrder
        ) {
          creditAmount = Math.min(100, Math.round(linkedOrder.total * 0.2));
        }
        resolutionNote =
          input.category === 'allergen_safety'
            ? 'Allergen safety incident escalated immediately to Kitchen Compliance QA.'
            : creditAmount > 0
              ? `Packaging/quality report logged with restaurant QA + ₹${creditAmount} goodwill credit.`
              : 'Packaging/quality report escalated to restaurant operations QA.';
        break;
      }
      case 'late_delivery': {
        status = 'PRIORITY_ESCALATED';
        resolutionNote = linkedOrder
          ? `Dispatch pinged for ${linkedOrder.restaurant_name} (${linkedOrder.id}). Priority SLA tracking active.`
          : 'Live dispatch escalation logged with regional rider support.';
        break;
      }
      case 'delivery_instruction': {
        status = 'RESOLVED';
        resolutionNote = linkedOrder
          ? `Delivery instruction attached to ${linkedOrder.id}: "${desc.slice(0, 120)}"`
          : `Saved rider instruction note: "${desc.slice(0, 120)}"`;
        if (linkedOrder && linkedOrder.status !== 'DELIVERED' && linkedOrder.status !== 'CANCELLED') {
          await this.store.updateOrder({
            ...linkedOrder,
            notes: desc.slice(0, 180),
            updated_at: new Date().toISOString(),
          });
        }
        break;
      }
      case 'refund_billing': {
        if (linkedOrder?.status === 'CANCELLED') {
          status = 'RESOLVED';
          resolutionNote = `Order ${linkedOrder.id} (₹${linkedOrder.total}) is already marked CANCELLED; refund settles within 2–4 business hours.`;
        } else {
          status = 'OPEN';
          resolutionNote = 'Billing & refund inquiry queued for payment reconciliation.';
        }
        break;
      }
      case 'general_feedback': {
        status = 'RESOLVED';
        resolutionNote = 'Thank you — feedback recorded for restaurant & Genie experience team.';
        break;
      }
    }

    const now = new Date().toISOString();
    const ticket: SupportTicket = {
      id: `sup_${randomUUID().slice(0, 8)}`,
      user_id: user.id,
      ...(linkedOrder ? { order_id: linkedOrder.id, restaurant_name: linkedOrder.restaurant_name } : {}),
      category: input.category,
      subject: subj.slice(0, 120),
      description: desc.slice(0, 500),
      status,
      credit_amount_inr: creditAmount,
      resolution_note: resolutionNote,
      created_at: now,
      updated_at: now,
    };

    return this.store.createSupportTicket(ticket);
  }

  async getOrderReceipt(user: User, orderId?: string): Promise<OrderReceiptBreakdown> {
    let target: Order | null = null;
    if (orderId?.trim()) {
      const candidate = await this.store.getOrderById(orderId.trim());
      if (!candidate || candidate.user_id !== user.id) {
        throw new GuardrailError('ORDER_NOT_FOUND', 'Order not found for your account.', 404);
      }
      target = candidate;
    } else {
      const orders = await this.store.listOrdersByUser(user.id);
      target = orders[0] ?? null;
    }

    if (!target) {
      throw new GuardrailError('NO_ORDERS', 'You have no placed orders yet to inspect.', 404);
    }

    const tickets = await this.store.listSupportTicketsByUser(user.id);
    const creditsOnOrder = tickets
      .filter((t) => t.order_id === target.id)
      .reduce((s, t) => s + t.credit_amount_inr, 0);

    return {
      order_id: target.id,
      restaurant_name: target.restaurant_name,
      status: target.status,
      created_at: target.created_at,
      delivery_address: target.delivery_address,
      ...(target.notes ? { notes: target.notes } : {}),
      items: target.items.map((i) => ({
        dish_id: i.dish_id,
        dish_name: i.dish_name,
        quantity: i.quantity,
        unit_price: i.unit_price,
        line_total: Number((i.unit_price * i.quantity).toFixed(2)),
      })),
      subtotal: target.subtotal,
      delivery_fee: target.delivery_fee,
      total_paid: target.total,
      gst_included_estimate: Number((target.subtotal * 0.05).toFixed(2)),
      credits_issued_on_order: creditsOnOrder,
      net_effective_spend: Math.max(0, Number((target.total - creditsOnOrder).toFixed(2))),
      timeline: target.timeline,
    };
  }
}
