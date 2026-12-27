import { useState, type FormEvent } from 'react';
import {
  Award,
  CheckCircle2,
  CreditCard,
  Headset,
  HelpCircle,
  MessageSquarePlus,
  Receipt,
  ShieldAlert,
  Sparkles,
  Wallet,
} from 'lucide-react';
import { api } from '../api';
import type {
  CustomerCrmSummary,
  OrderReceiptBreakdown,
  SupportCategory,
  SupportTicket,
} from '../types';

const POPULAR_QUERIES: Array<{ label: string; prompt: string; badge: string }> = [
  {
    label: 'Where is my latest order?',
    prompt: 'Where is my latest order right now? Show live status and ETA.',
    badge: 'Track Order',
  },
  {
    label: 'Missing item / issue refund',
    prompt: 'I had a missing item in my last order — please log a support ticket and check refund eligibility.',
    badge: 'Instant Credit',
  },
  {
    label: 'Order is late — escalate',
    prompt: 'My order seems delayed — escalate it to dispatch support and check ETA.',
    badge: 'Priority Care',
  },
  {
    label: 'Show GST bill & spend summary',
    prompt: 'Show my itemized bill receipt, delivery fee breakdown, total spend, and loyalty tier.',
    badge: 'Billing / CRM',
  },
  {
    label: 'Add rider note: leave at gate',
    prompt: 'Save a delivery instruction for the rider: Leave the bag at the security gate and call on arrival.',
    badge: 'Rider Note',
  },
  {
    label: 'Delivery fee & cancellation rules',
    prompt: 'What are Twiggy delivery fees, free delivery limit, and order cancellation policies?',
    badge: 'App FAQ',
  },
];

const CATEGORIES: Array<{ value: SupportCategory; label: string }> = [
  { value: 'missing_item', label: 'Missing Item (Instant Credit Review)' },
  { value: 'wrong_item', label: 'Wrong Dish Delivered' },
  { value: 'late_delivery', label: 'Late Delivery / Dispatch Escalation' },
  { value: 'quality_packaging', label: 'Packaging / Spill Issue' },
  { value: 'allergen_safety', label: 'Allergen / Dietary Safety Concern' },
  { value: 'delivery_instruction', label: 'Rider / Delivery Instruction' },
  { value: 'refund_billing', label: 'Refund / Billing Question' },
  { value: 'general_feedback', label: 'Restaurant / App Feedback' },
];

export function CareCrmPanel({
  token,
  summary,
  onAskGenie,
  onTicketCreated,
}: {
  token: string | null;
  summary: CustomerCrmSummary | null;
  onAskGenie: (prompt: string) => void;
  onTicketCreated: (ticket: SupportTicket) => Promise<void>;
}) {
  const [category, setCategory] = useState<SupportCategory>('missing_item');
  const [orderId, setOrderId] = useState('');
  const [subject, setSubject] = useState('');
  const [description, setDescription] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [ticketError, setTicketError] = useState('');
  const [receipt, setReceipt] = useState<OrderReceiptBreakdown | null>(null);
  const [receiptError, setReceiptError] = useState('');

  async function handleSubmitTicket(e: FormEvent) {
    e.preventDefault();
    if (!token || !subject.trim() || !description.trim()) return;
    setTicketError('');
    setSubmitting(true);
    try {
      const created = await api.createSupportTicket(token, {
        category,
        subject: subject.trim(),
        description: description.trim(),
        order_id: orderId || undefined,
      });
      setSubject('');
      setDescription('');
      await onTicketCreated(created);
    } catch (err) {
      setTicketError(err instanceof Error ? err.message : 'Failed to create ticket');
    } finally {
      setSubmitting(false);
    }
  }

  async function handleLoadReceipt(targetOrderId?: string) {
    if (!token) return;
    setReceiptError('');
    try {
      const r = await api.getOrderReceipt(token, targetOrderId);
      setReceipt(r);
    } catch (err) {
      setReceiptError(err instanceof Error ? err.message : 'No order receipt found');
    }
  }

  return (
    <div className="space-y-3.5 text-xs">
      {/* LOYALTY & CRM METRICS */}
      <div className="rounded-2xl border border-[#2A2620] bg-[#161411] p-3.5 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <Award className="h-4 w-4 text-amber-400" />
            <div>
              <h2 className="font-bold text-sm text-[#F6F2EB]">
                {summary?.loyalty_tier ?? 'Twiggy Bronze'}
              </h2>
              <p className="text-[11px] text-stone-400">
                {summary?.next_tier_hint ?? 'Place orders to unlock VIP priority dispatch'}
              </p>
            </div>
          </div>
          <span className="inline-flex items-center gap-1 rounded-full bg-emerald-500/15 border border-emerald-500/35 px-2.5 py-0.5 font-mono font-bold text-emerald-300">
            <Wallet className="h-3 w-3" /> Credits: ₹{summary?.stats.total_credits_inr ?? 0}
          </span>
        </div>

        <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 font-mono">
          <div className="rounded-xl border border-[#2A2620] bg-[#0E0D0B] p-2">
            <div className="text-[10px] text-stone-500">Orders</div>
            <div className="text-sm font-bold text-[#F6F2EB]">{summary?.stats.total_orders ?? 0}</div>
          </div>
          <div className="rounded-xl border border-[#2A2620] bg-[#0E0D0B] p-2">
            <div className="text-[10px] text-stone-500">Active</div>
            <div className="text-sm font-bold text-[#FF8A54]">{summary?.stats.active_orders ?? 0}</div>
          </div>
          <div className="rounded-xl border border-[#2A2620] bg-[#0E0D0B] p-2">
            <div className="text-[10px] text-stone-500">Total Spend</div>
            <div className="text-sm font-bold text-[#F6F2EB]">₹{summary?.stats.total_spent_inr ?? 0}</div>
          </div>
          <div className="rounded-xl border border-[#2A2620] bg-[#0E0D0B] p-2">
            <div className="text-[10px] text-stone-500">Avg Order</div>
            <div className="text-sm font-bold text-emerald-300">₹{summary?.stats.avg_order_value_inr ?? 0}</div>
          </div>
        </div>
      </div>

      {/* POPULAR DELIVERY & CRM QUERIES FOR GENIE */}
      <div className="rounded-2xl border border-[#2A2620] bg-[#161411] p-3.5 space-y-2.5">
        <div className="flex items-center gap-2">
          <Headset className="h-4 w-4 text-[#FF6B2B]" />
          <h3 className="font-bold text-[#F6F2EB]">Ask Genie · Popular Delivery & Care Queries</h3>
        </div>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
          {POPULAR_QUERIES.map((q) => (
            <button
              key={q.label}
              type="button"
              onClick={() => onAskGenie(q.prompt)}
              className="flex items-center justify-between gap-2 rounded-xl border border-[#2A2620] bg-[#0E0D0B] px-3 py-2 text-left hover:border-[#FF6B2B] transition"
            >
              <span className="font-medium text-stone-200">{q.label}</span>
              <span className="shrink-0 rounded-full bg-[#FF6B2B]/15 px-2 py-0.5 text-[10px] font-mono font-bold text-[#FF8A54]">
                {q.badge}
              </span>
            </button>
          ))}
        </div>
      </div>

      {/* DIRECT RECEIPT INSPECTOR */}
      <div className="rounded-2xl border border-[#2A2620] bg-[#161411] p-3.5 space-y-2">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <Receipt className="h-4 w-4 text-sky-400" />
            <h3 className="font-bold text-[#F6F2EB]">Order Invoice & Delivery Breakdown</h3>
          </div>
          <button
            type="button"
            onClick={() => void handleLoadReceipt(orderId || undefined)}
            className="rounded-xl border border-sky-500/40 bg-sky-500/15 px-2.5 py-1 text-[11px] font-bold text-sky-300 hover:bg-sky-500 hover:text-stone-950"
          >
            Inspect Latest Bill
          </button>
        </div>
        {receiptError && <p className="text-[11px] text-amber-300">{receiptError}</p>}
        {receipt && (
          <div className="rounded-xl border border-[#2A2620] bg-[#0E0D0B] p-3 space-y-1.5 font-mono text-[11px]">
            <div className="flex justify-between font-bold text-[#F6F2EB]">
              <span>{receipt.restaurant_name}</span>
              <span>{receipt.order_id}</span>
            </div>
            {receipt.items.map((i) => (
              <div key={i.dish_id} className="flex justify-between text-stone-300">
                <span>
                  {i.quantity}x {i.dish_name}
                </span>
                <span>₹{i.line_total}</span>
              </div>
            ))}
            <div className="border-t border-[#2A2620] pt-1 flex justify-between text-stone-400">
              <span>Delivery Fee (est. 5% GST incl. ₹{receipt.gst_included_estimate})</span>
              <span>{receipt.delivery_fee === 0 ? 'FREE' : `₹${receipt.delivery_fee}`}</span>
            </div>
            <div className="flex justify-between font-bold text-emerald-300">
              <span>Total Paid (Net after ₹{receipt.credits_issued_on_order} credits)</span>
              <span>
                ₹{receipt.total_paid} (Net ₹{receipt.net_effective_spend})
              </span>
            </div>
          </div>
        )}
      </div>

      {/* LOG SUPPORT TICKET */}
      <form
        onSubmit={(e) => void handleSubmitTicket(e)}
        className="rounded-2xl border border-[#2A2620] bg-[#161411] p-3.5 space-y-2.5"
      >
        <div className="flex items-center gap-2">
          <MessageSquarePlus className="h-4 w-4 text-emerald-400" />
          <h3 className="font-bold text-[#F6F2EB]">Open Support Ticket / Care Request</h3>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
          <select
            aria-label="Issue category"
            value={category}
            onChange={(e) => setCategory(e.target.value as SupportCategory)}
            className="rounded-xl border border-[#2A2620] bg-[#0E0D0B] px-2.5 py-2 text-xs text-[#F6F2EB]"
          >
            {CATEGORIES.map((c) => (
              <option key={c.value} value={c.value}>
                {c.label}
              </option>
            ))}
          </select>

          <select
            aria-label="Related order"
            value={orderId}
            onChange={(e) => setOrderId(e.target.value)}
            className="rounded-xl border border-[#2A2620] bg-[#0E0D0B] px-2.5 py-2 text-xs text-[#F6F2EB]"
          >
            <option value="">Latest Order (Auto-link)</option>
            {(summary?.recent_orders ?? []).map((o) => (
              <option key={o.id} value={o.id}>
                {o.restaurant_name} · ₹{o.total} ({o.status})
              </option>
            ))}
          </select>
        </div>

        <input
          type="text"
          required
          value={subject}
          onChange={(e) => setSubject(e.target.value)}
          placeholder="Short subject (e.g. Missing raita box / Escalate delay)"
          className="w-full rounded-xl border border-[#2A2620] bg-[#0E0D0B] px-3 py-2 text-xs text-[#F6F2EB] placeholder:text-stone-500"
        />
        <textarea
          rows={2}
          required
          value={description}
          onChange={(e) => setDescription(e.target.value)}
          placeholder="Describe the issue or rider instruction..."
          className="w-full rounded-xl border border-[#2A2620] bg-[#0E0D0B] px-3 py-2 text-xs text-[#F6F2EB] placeholder:text-stone-500"
        />

        {ticketError && (
          <div role="alert" className="rounded-xl border border-rose-500/40 bg-rose-950/30 px-3 py-1.5 text-rose-300">
            {ticketError}
          </div>
        )}

        <button
          type="submit"
          disabled={submitting}
          className="inline-flex items-center gap-1.5 rounded-xl bg-[#FF6B2B] px-3.5 py-2 text-xs font-bold text-white hover:bg-[#e85d22] disabled:opacity-50"
        >
          <Sparkles className="h-3.5 w-3.5" />
          {submitting ? 'Submitting...' : 'Submit Care Ticket'}
        </button>
      </form>

      {/* ACTIVE & RESOLVED TICKETS */}
      {summary && summary.tickets.length > 0 && (
        <div className="rounded-2xl border border-[#2A2620] bg-[#161411] p-3.5 space-y-2">
          <div className="flex items-center justify-between">
            <h3 className="font-bold text-[#F6F2EB] flex items-center gap-1.5">
              <CreditCard className="h-4 w-4 text-emerald-400" />
              Your Care Tickets ({summary.tickets.length})
            </h3>
          </div>
          <div className="space-y-2">
            {summary.tickets.map((t) => (
              <article
                key={t.id}
                className="rounded-xl border border-[#2A2620] bg-[#0E0D0B] p-2.5 space-y-1"
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="font-bold text-[#F6F2EB]">
                    {t.subject} {t.restaurant_name ? `· ${t.restaurant_name}` : ''}
                  </span>
                  <span
                    className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[10px] font-mono font-bold ${
                      t.status === 'AUTO_CREDITED' || t.status === 'RESOLVED'
                        ? 'bg-emerald-500/15 text-emerald-300'
                        : t.status === 'PRIORITY_ESCALATED'
                          ? 'bg-amber-500/15 text-amber-300'
                          : 'bg-sky-500/15 text-sky-300'
                    }`}
                  >
                    {t.status === 'PRIORITY_ESCALATED' ? (
                      <ShieldAlert className="h-2.5 w-2.5" />
                    ) : (
                      <CheckCircle2 className="h-2.5 w-2.5" />
                    )}
                    {t.status}
                    {t.credit_amount_inr > 0 ? ` · +₹${t.credit_amount_inr}` : ''}
                  </span>
                </div>
                <p className="text-[11px] text-stone-400">{t.resolution_note}</p>
              </article>
            ))}
          </div>
        </div>
      )}

      {/* DELIVERY POLICIES FAQ */}
      {summary && (
        <div className="rounded-2xl border border-[#2A2620] bg-[#161411] p-3.5 space-y-2">
          <h3 className="font-bold text-[#F6F2EB] flex items-center gap-1.5">
            <HelpCircle className="h-4 w-4 text-sky-400" />
            Delivery & Care Policies
          </h3>
          <dl className="grid grid-cols-1 sm:grid-cols-2 gap-2 text-[11px]">
            {Object.entries(summary.delivery_policies).map(([k, v]) => (
              <div key={k} className="rounded-xl border border-[#2A2620] bg-[#0E0D0B] p-2">
                <dt className="font-mono font-bold text-[#FF8A54] uppercase text-[10px]">
                  {k.replace(/_/g, ' ')}
                </dt>
                <dd className="text-stone-400 mt-0.5">{v}</dd>
              </div>
            ))}
          </dl>
        </div>
      )}
    </div>
  );
}
