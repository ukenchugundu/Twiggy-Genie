import { Bike, Check, ChefHat, Clock, MapPin, PackageCheck, Receipt, XCircle } from 'lucide-react';
import type { Order, OrderStatus } from '../types';

const STEPS: OrderStatus[] = [
  'PLACED',
  'ACCEPTED',
  'PREPARING',
  'OUT_FOR_DELIVERY',
  'DELIVERED',
];

const LABELS: Record<OrderStatus, string> = {
  PLACED: 'Placed',
  ACCEPTED: 'Accepted',
  PREPARING: 'Kitchen',
  OUT_FOR_DELIVERY: 'Dispatch',
  DELIVERED: 'Delivered',
  CANCELLED: 'Cancelled',
};

const HEADLINES: Record<OrderStatus, string> = {
  PLACED: 'Transmitting order to kitchen...',
  ACCEPTED: 'Kitchen confirmed & queued',
  PREPARING: 'Chef preparing dishes live',
  OUT_FOR_DELIVERY: 'Courier en route to your pin',
  DELIVERED: 'Order delivered cleanly',
  CANCELLED: 'Order cancelled',
};

export function OrderTrackerCard({
  order,
  compact = false,
  onCancel,
}: {
  order: Order;
  compact?: boolean;
  onCancel?: (orderId: string) => void;
}) {
  const activeIdx = STEPS.indexOf(order.status);
  const isCancelled = order.status === 'CANCELLED';
  const isDelivered = order.status === 'DELIVERED';
  const latestNote = order.timeline[order.timeline.length - 1]?.note ?? HEADLINES[order.status];

  return (
    <article
      className={`rounded-2xl border bg-[#161411] ${
        isCancelled
          ? 'border-rose-500/40'
          : isDelivered
            ? 'border-emerald-500/40'
            : 'border-[#FF6B2B]/40'
      } ${compact ? 'p-3' : 'p-4'}`}
    >
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div className="flex items-start gap-2.5">
          <div
            className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border ${
              isCancelled
                ? 'bg-rose-500/15 border-rose-500/30 text-rose-400'
                : isDelivered
                  ? 'bg-emerald-500/15 border-emerald-500/30 text-emerald-400'
                  : 'bg-[#FF6B2B]/15 border-[#FF6B2B]/30 text-[#FF6B2B]'
            }`}
          >
            {isCancelled ? (
              <XCircle className="h-4 w-4" />
            ) : order.status === 'OUT_FOR_DELIVERY' ? (
              <Bike className="h-4 w-4" />
            ) : order.status === 'PREPARING' ? (
              <ChefHat className="h-4 w-4" />
            ) : isDelivered ? (
              <PackageCheck className="h-4 w-4" />
            ) : (
              <Receipt className="h-4 w-4" />
            )}
          </div>
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <h3 className="font-bold text-[#F6F2EB] text-xs sm:text-sm">{HEADLINES[order.status]}</h3>
              <span className="rounded bg-[#23201B] px-1.5 py-0.5 font-mono text-[10px] text-stone-400">
                {order.id}
              </span>
            </div>
            <p className="text-xs text-stone-400 mt-0.5">
              <span className="font-semibold text-stone-200">{order.restaurant_name}</span> ·{' '}
              {order.items.map((i) => `${i.quantity}× ${i.dish_name}`).join(', ')} ·{' '}
              <span className="font-mono font-bold text-[#F6F2EB]">₹{order.total}</span>
            </p>
          </div>
        </div>

        <div className="flex items-center gap-1.5">
          {!isCancelled && !isDelivered && (
            <span className="inline-flex items-center gap-1 rounded-full bg-emerald-500/15 border border-emerald-500/30 px-2.5 py-0.5 text-[11px] font-mono font-bold text-emerald-300">
              <Clock className="h-3 w-3" />
              {order.delivery_eta_minutes}m
            </span>
          )}
          <span
            className={`inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-[11px] font-bold ${
              isCancelled
                ? 'bg-rose-500/15 text-rose-300'
                : isDelivered
                  ? 'bg-emerald-500/15 text-emerald-300'
                  : 'bg-[#FF6B2B]/20 text-[#FF8A54]'
            }`}
          >
            {LABELS[order.status]}
          </span>
        </div>
      </div>

      {!isCancelled && (
        <div className="mt-3 grid grid-cols-5 gap-1.5">
          {STEPS.map((st, idx) => {
            const reached = activeIdx >= idx;
            return (
              <div key={st} className="flex flex-col items-center">
                <div className="h-1.5 w-full overflow-hidden rounded-full bg-[#2A2620]">
                  <div
                    className={`h-full rounded-full transition-all duration-500 ${
                      isDelivered
                        ? 'bg-emerald-400 w-full'
                        : reached
                          ? 'bg-[#FF6B2B] w-full'
                          : 'w-0'
                    }`}
                  />
                </div>
                <span
                  className={`mt-1 text-[10px] font-mono text-center flex items-center gap-0.5 ${
                    reached ? 'text-stone-200 font-semibold' : 'text-stone-500'
                  }`}
                >
                  {reached && <Check className="h-2.5 w-2.5 text-emerald-400 shrink-0" />}
                  {LABELS[st]}
                </span>
              </div>
            );
          })}
        </div>
      )}

      <div className="mt-2.5 flex flex-wrap items-center justify-between gap-2 border-t border-[#2A2620] pt-2 text-[11px] text-stone-400">
        <span className="flex items-center gap-1.5 min-w-0">
          <MapPin className="h-3 w-3 text-[#FF6B2B] shrink-0" />
          <span className="truncate">
            {latestNote} · {order.delivery_address}
          </span>
        </span>
        {onCancel && !isDelivered && !isCancelled && (
          <button
            type="button"
            onClick={() => onCancel(order.id)}
            className="rounded-lg border border-rose-500/40 bg-rose-500/10 px-2.5 py-0.5 text-[11px] font-semibold text-rose-300 hover:bg-rose-500/20"
          >
            Cancel
          </button>
        )}
      </div>
    </article>
  );
}
