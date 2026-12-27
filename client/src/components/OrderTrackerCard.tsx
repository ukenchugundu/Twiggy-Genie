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
  PLACED: 'Order Placed',
  ACCEPTED: 'Confirmed',
  PREPARING: 'Cooking',
  OUT_FOR_DELIVERY: 'On the way',
  DELIVERED: 'Delivered',
  CANCELLED: 'Cancelled',
};

const HEADLINES: Record<OrderStatus, string> = {
  PLACED: 'Sending order to restaurant...',
  ACCEPTED: 'Restaurant accepted your order!',
  PREPARING: 'Chef is preparing your fresh meal',
  OUT_FOR_DELIVERY: 'Delivery partner is on the way to you',
  DELIVERED: 'Delivered! Enjoy your meal',
  CANCELLED: 'Order was cancelled',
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
      className={`rounded-2xl border bg-white shadow-sm ${
        isCancelled
          ? 'border-rose-200'
          : isDelivered
            ? 'border-emerald-200'
            : 'border-orange-200'
      } ${compact ? 'p-3.5' : 'p-4'}`}
    >
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div className="flex items-start gap-3">
          <div
            className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-2xl ${
              isCancelled
                ? 'bg-rose-100 text-rose-600'
                : isDelivered
                  ? 'bg-emerald-100 text-emerald-700'
                  : 'bg-[#FC8019]/15 text-[#FC8019]'
            }`}
          >
            {isCancelled ? (
              <XCircle className="h-5 w-5" />
            ) : order.status === 'OUT_FOR_DELIVERY' ? (
              <Bike className="h-5 w-5 animate-bounce" />
            ) : order.status === 'PREPARING' ? (
              <ChefHat className="h-5 w-5" />
            ) : isDelivered ? (
              <PackageCheck className="h-5 w-5" />
            ) : (
              <Receipt className="h-5 w-5" />
            )}
          </div>
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <h3 className="font-bold text-stone-900 text-sm">{HEADLINES[order.status]}</h3>
              <span className="rounded-md bg-stone-100 px-1.5 py-0.5 font-mono text-[11px] text-stone-500">
                #{order.id}
              </span>
            </div>
            <p className="text-xs text-stone-600 mt-0.5">
              <span className="font-semibold text-stone-800">{order.restaurant_name}</span> ·{' '}
              {order.items.map((i) => `${i.quantity}× ${i.dish_name}`).join(', ')} ·{' '}
              <span className="font-semibold text-stone-900">₹{order.total}</span>
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2">
          {!isCancelled && !isDelivered && (
            <span className="inline-flex items-center gap-1 rounded-full bg-emerald-600 px-3 py-1 text-xs font-bold text-white shadow-sm">
              <Clock className="h-3.5 w-3.5" />
              {order.delivery_eta_minutes} mins
            </span>
          )}
          <span
            className={`inline-flex items-center gap-1 rounded-full px-2.5 py-1 text-xs font-semibold ${
              isCancelled
                ? 'bg-rose-100 text-rose-700'
                : isDelivered
                  ? 'bg-emerald-100 text-emerald-700'
                  : 'bg-orange-100 text-[#d96707]'
            }`}
          >
            {LABELS[order.status]}
          </span>
        </div>
      </div>

      {!isCancelled && (
        <div className="mt-3.5 grid grid-cols-5 gap-1.5">
          {STEPS.map((st, idx) => {
            const reached = activeIdx >= idx;
            const current = activeIdx === idx && !isDelivered;
            return (
              <div key={st} className="flex flex-col items-center">
                <div className="relative h-2 w-full overflow-hidden rounded-full bg-stone-200">
                  <div
                    className={`h-full rounded-full transition-all duration-500 ${
                      isDelivered
                        ? 'bg-emerald-500 w-full'
                        : reached
                          ? 'bg-[#FC8019] w-full'
                          : 'w-0'
                    } ${current ? 'animate-pulse' : ''}`}
                  />
                </div>
                <span
                  className={`mt-1.5 text-[10px] text-center leading-tight flex items-center gap-0.5 ${
                    reached ? 'text-stone-900 font-semibold' : 'text-stone-400'
                  }`}
                >
                  {reached && <Check className="h-2.5 w-2.5 text-emerald-600 shrink-0" />}
                  {LABELS[st]}
                </span>
              </div>
            );
          })}
        </div>
      )}

      <div className="mt-3 flex flex-wrap items-center justify-between gap-2 border-t border-stone-100 pt-2.5 text-xs text-stone-500">
        <span className="flex items-center gap-1.5">
          <MapPin className="h-3.5 w-3.5 text-[#FC8019] shrink-0" />
          <span className="truncate max-w-md">
            {latestNote} · {order.delivery_address}
          </span>
        </span>
        {onCancel && !isDelivered && !isCancelled && (
          <button
            type="button"
            onClick={() => onCancel(order.id)}
            className="rounded-lg border border-rose-200 bg-rose-50 px-2.5 py-1 text-xs font-semibold text-rose-600 hover:bg-rose-100"
          >
            Cancel Order
          </button>
        )}
      </div>
    </article>
  );
}
