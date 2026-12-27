import { Check, Clock, Package, Truck, XCircle } from 'lucide-react';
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
  PREPARING: 'Preparing',
  OUT_FOR_DELIVERY: 'On the way',
  DELIVERED: 'Delivered',
  CANCELLED: 'Cancelled',
};

export function OrderTrackerCard({
  order,
  onCancel,
}: {
  order: Order;
  onCancel?: (orderId: string) => void;
}) {
  const activeIdx = STEPS.indexOf(order.status);
  const isCancelled = order.status === 'CANCELLED';

  return (
    <div className="rounded-xl border border-stone-800 bg-stone-900/90 p-3.5 text-sm">
      <div className="flex items-start justify-between gap-2 mb-2.5">
        <div>
          <div className="flex items-center gap-2">
            <span className="font-semibold text-stone-100">{order.restaurant_name}</span>
            <span className="font-mono text-[11px] text-stone-400">{order.id}</span>
          </div>
          <div className="text-xs text-stone-400 mt-0.5">
            {order.items.map((i) => `${i.quantity}× ${i.dish_name}`).join(', ')} · ₹{order.total}
          </div>
        </div>
        <span
          className={`inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-xs font-semibold ${
            isCancelled
              ? 'bg-rose-500/20 text-rose-300'
              : order.status === 'DELIVERED'
                ? 'bg-emerald-500/20 text-emerald-300'
                : 'bg-amber-500/20 text-amber-300'
          }`}
        >
          {isCancelled ? (
            <XCircle className="h-3.5 w-3.5" />
          ) : order.status === 'OUT_FOR_DELIVERY' ? (
            <Truck className="h-3.5 w-3.5" />
          ) : order.status === 'DELIVERED' ? (
            <Check className="h-3.5 w-3.5" />
          ) : (
            <Package className="h-3.5 w-3.5" />
          )}
          {LABELS[order.status]}
        </span>
      </div>

      {!isCancelled && (
        <div className="grid grid-cols-5 gap-1 my-3">
          {STEPS.map((st, idx) => {
            const reached = activeIdx >= idx;
            return (
              <div key={st} className="flex flex-col items-center">
                <div
                  className={`h-1.5 w-full rounded-full transition-colors ${
                    reached ? 'bg-orange-500' : 'bg-stone-800'
                  }`}
                />
                <span
                  className={`mt-1 text-[10px] text-center ${
                    reached ? 'text-orange-300 font-medium' : 'text-stone-500'
                  }`}
                >
                  {LABELS[st]}
                </span>
              </div>
            );
          })}
        </div>
      )}

      <div className="flex items-center justify-between text-xs text-stone-400 pt-1 border-t border-stone-800/80">
        <span className="flex items-center gap-1">
          <Clock className="h-3.5 w-3.5 text-stone-500" />
          ETA {order.delivery_eta_minutes}m · {order.delivery_address}
        </span>
        {onCancel && order.status !== 'DELIVERED' && order.status !== 'CANCELLED' && (
          <button
            type="button"
            onClick={() => onCancel(order.id)}
            className="text-rose-400 hover:text-rose-300 font-medium"
          >
            Cancel
          </button>
        )}
      </div>
    </div>
  );
}
