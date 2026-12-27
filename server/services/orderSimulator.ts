import { EventEmitter } from 'node:events';
import type { Order, OrderStatus } from '../../shared/types.js';
import type { Store } from '../db/store.js';

const STATUS_PROGRESSION: Array<{ from: OrderStatus; to: OrderStatus; note: string }> = [
  { from: 'PLACED', to: 'ACCEPTED', note: 'Restaurant accepted your order' },
  { from: 'ACCEPTED', to: 'PREPARING', note: 'Kitchen started preparing your dishes' },
  { from: 'PREPARING', to: 'OUT_FOR_DELIVERY', note: 'Delivery partner picked up your order' },
  { from: 'OUT_FOR_DELIVERY', to: 'DELIVERED', note: 'Order delivered — enjoy your meal!' },
];

export class OrderSimulator {
  private emitter = new EventEmitter();
  private timers = new Map<string, NodeJS.Timeout>();

  constructor(
    private readonly store: Store,
    private readonly stepDelayMs = Number(process.env.ORDER_STEP_DELAY_MS ?? 8000),
  ) {
    this.emitter.setMaxListeners(100);
  }

  onOrderUpdate(listener: (order: Order) => void): () => void {
    this.emitter.on('order_update', listener);
    return () => this.emitter.off('order_update', listener);
  }

  emitUpdate(order: Order): void {
    this.emitter.emit('order_update', order);
  }

  async resumeActiveOrders(): Promise<void> {
    const active = await this.store.listActiveOrders();
    for (const order of active) {
      this.scheduleNextTransition(order.id);
    }
  }

  scheduleNextTransition(orderId: string): void {
    this.clearTimer(orderId);
    const timer = setTimeout(() => {
      void this.advanceOrder(orderId);
    }, this.stepDelayMs);
    timer.unref?.();
    this.timers.set(orderId, timer);
  }

  clearTimer(orderId: string): void {
    const existing = this.timers.get(orderId);
    if (existing) {
      clearTimeout(existing);
      this.timers.delete(orderId);
    }
  }

  async advanceOrder(orderId: string): Promise<Order | null> {
    const order = await this.store.getOrderById(orderId);
    if (!order) return null;
    if (order.status === 'DELIVERED' || order.status === 'CANCELLED') {
      this.clearTimer(orderId);
      return order;
    }

    const next = STATUS_PROGRESSION.find((s) => s.from === order.status);
    if (!next) {
      this.clearTimer(orderId);
      return order;
    }

    const now = new Date().toISOString();
    const updated: Order = {
      ...order,
      status: next.to,
      updated_at: now,
      timeline: [...order.timeline, { status: next.to, at: now, note: next.note }],
    };
    await this.store.updateOrder(updated);
    this.emitUpdate(updated);

    if (updated.status !== 'DELIVERED') {
      this.scheduleNextTransition(updated.id);
    } else {
      this.clearTimer(updated.id);
    }
    return updated;
  }

  stopAll(): void {
    for (const timer of this.timers.values()) {
      clearTimeout(timer);
    }
    this.timers.clear();
  }
}
