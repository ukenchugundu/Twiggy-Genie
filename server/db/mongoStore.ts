import { Db, MongoClient } from 'mongodb';
import type {
  Cart,
  ChatSession,
  Dish,
  GroupOrder,
  Order,
  OrderConfirmation,
  Restaurant,
  SupportTicket,
  User,
} from '../../shared/types.js';
import type { Store } from './store.js';

export class MongoStore implements Store {
  readonly kind = 'mongodb' as const;
  private client: MongoClient;
  private db!: Db;

  constructor(private readonly uri: string) {
    this.client = new MongoClient(this.uri);
  }

  async init(): Promise<void> {
    await this.client.connect();
    this.db = this.client.db();
    await Promise.all([
      this.db.collection<Restaurant>('restaurants').createIndex({ id: 1 }, { unique: true }),
      this.db.collection<Restaurant>('restaurants').createIndex({ city: 1, cuisine: 1 }),
      this.db.collection<Dish>('dishes').createIndex({ id: 1 }, { unique: true }),
      this.db.collection<Dish>('dishes').createIndex({ restaurant_id: 1 }),
      this.db.collection<User>('users').createIndex({ id: 1 }, { unique: true }),
      this.db.collection<User>('users').createIndex({ email: 1 }, { unique: true }),
      this.db.collection<Cart>('carts').createIndex({ user_id: 1 }, { unique: true }),
      this.db
        .collection<OrderConfirmation>('order_confirmations')
        .createIndex({ confirmation_id: 1 }, { unique: true }),
      this.db.collection<Order>('orders').createIndex({ id: 1 }, { unique: true }),
      this.db.collection<Order>('orders').createIndex({ user_id: 1, created_at: -1 }),
      this.db.collection<ChatSession>('chat_sessions').createIndex({ id: 1, user_id: 1 }, { unique: true }),
      this.db.collection<GroupOrder>('group_orders').createIndex({ code: 1 }, { unique: true }),
      this.db.collection<SupportTicket>('support_tickets').createIndex({ id: 1 }, { unique: true }),
      this.db.collection<SupportTicket>('support_tickets').createIndex({ user_id: 1, created_at: -1 }),
    ]);
  }

  async close(): Promise<void> {
    await this.client.close();
  }

  private stripId<T>(doc: (T & { _id?: unknown }) | null): T | null {
    if (!doc) return null;
    const { _id, ...rest } = doc;
    void _id;
    const cleaned: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(rest as Record<string, unknown>)) {
      // Keep explicit nullable fields like restaurant_id / previous_interaction_id, drop null on optional fields
      if (
        v === null &&
        (k === 'notes' || k === 'cancelled_reason' || k === 'order_id')
      ) {
        continue;
      }
      cleaned[k] = v;
    }
    return cleaned as T;
  }

  private omitUndefined<T extends Record<string, unknown>>(obj: T): T {
    const out: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(obj)) {
      if (v !== undefined) out[k] = v;
    }
    return out as T;
  }

  async countRestaurants(): Promise<number> {
    return this.db.collection('restaurants').countDocuments();
  }

  async countDishes(): Promise<number> {
    return this.db.collection('dishes').countDocuments();
  }

  async seedCatalog(restaurants: Restaurant[], dishes: Dish[]): Promise<void> {
    if (restaurants.length > 0) {
      await this.db.collection<Restaurant>('restaurants').bulkWrite(
        restaurants.map((r) => ({
          updateOne: { filter: { id: r.id }, update: { $set: r }, upsert: true },
        })),
      );
    }
    if (dishes.length > 0) {
      await this.db.collection<Dish>('dishes').bulkWrite(
        dishes.map((d) => ({
          updateOne: { filter: { id: d.id }, update: { $set: d }, upsert: true },
        })),
      );
    }
  }

  async getAllRestaurants(): Promise<Restaurant[]> {
    const docs = await this.db
      .collection<Restaurant>('restaurants')
      .find({}, { projection: { _id: 0 } })
      .sort({ id: 1 })
      .toArray();
    return docs as Restaurant[];
  }

  async getRestaurantById(id: string): Promise<Restaurant | null> {
    const doc = await this.db
      .collection<Restaurant>('restaurants')
      .findOne({ id }, { projection: { _id: 0 } });
    return this.stripId(doc);
  }

  async getAllDishes(): Promise<Dish[]> {
    const docs = await this.db
      .collection<Dish>('dishes')
      .find({}, { projection: { _id: 0 } })
      .sort({ id: 1 })
      .toArray();
    return docs as Dish[];
  }

  async getDishesByRestaurant(restaurantId: string): Promise<Dish[]> {
    const docs = await this.db
      .collection<Dish>('dishes')
      .find({ restaurant_id: restaurantId }, { projection: { _id: 0 } })
      .sort({ id: 1 })
      .toArray();
    return docs as Dish[];
  }

  async getDishById(id: string): Promise<Dish | null> {
    const doc = await this.db
      .collection<Dish>('dishes')
      .findOne({ id }, { projection: { _id: 0 } });
    return this.stripId(doc);
  }

  async createUser(user: User): Promise<User> {
    const normalized = { ...user, email: user.email.toLowerCase() };
    await this.db.collection<User>('users').insertOne({ ...normalized });
    return normalized;
  }

  async getUserById(id: string): Promise<User | null> {
    const doc = await this.db
      .collection<User>('users')
      .findOne({ id }, { projection: { _id: 0 } });
    return this.stripId(doc);
  }

  async getUserByEmail(email: string): Promise<User | null> {
    const doc = await this.db
      .collection<User>('users')
      .findOne({ email: email.toLowerCase() }, { projection: { _id: 0 } });
    return this.stripId(doc);
  }

  async updateUser(
    id: string,
    patch: Partial<Omit<User, 'id' | 'created_at'>>,
  ): Promise<User | null> {
    const normalizedPatch = { ...patch };
    if (normalizedPatch.email) {
      normalizedPatch.email = normalizedPatch.email.toLowerCase();
    }
    const res = await this.db
      .collection<User>('users')
      .findOneAndUpdate(
        { id },
        { $set: normalizedPatch },
        { returnDocument: 'after', projection: { _id: 0 } },
      );
    return this.stripId(res);
  }

  async getCart(userId: string): Promise<Cart> {
    const doc = await this.db
      .collection<Cart>('carts')
      .findOne({ user_id: userId }, { projection: { _id: 0 } });
    if (doc) return doc as Cart;
    return {
      user_id: userId,
      restaurant_id: null,
      restaurant_name: null,
      items: [],
      updated_at: new Date().toISOString(),
    };
  }

  async saveCart(cart: Cart): Promise<Cart> {
    await this.db
      .collection<Cart>('carts')
      .updateOne({ user_id: cart.user_id }, { $set: cart }, { upsert: true });
    return cart;
  }

  async clearCart(userId: string): Promise<Cart> {
    const empty: Cart = {
      user_id: userId,
      restaurant_id: null,
      restaurant_name: null,
      items: [],
      updated_at: new Date().toISOString(),
    };
    return this.saveCart(empty);
  }

  async createConfirmation(conf: OrderConfirmation): Promise<OrderConfirmation> {
    await this.db
      .collection<OrderConfirmation>('order_confirmations')
      .insertOne(this.omitUndefined({ ...conf }));
    return conf;
  }

  async getConfirmation(confirmationId: string): Promise<OrderConfirmation | null> {
    const doc = await this.db
      .collection<OrderConfirmation>('order_confirmations')
      .findOne({ confirmation_id: confirmationId }, { projection: { _id: 0 } });
    return this.stripId(doc);
  }

  async markConfirmationUsed(confirmationId: string): Promise<boolean> {
    const res = await this.db
      .collection<OrderConfirmation>('order_confirmations')
      .updateOne({ confirmation_id: confirmationId, used: false }, { $set: { used: true } });
    return res.modifiedCount > 0;
  }

  async createOrder(order: Order): Promise<Order> {
    await this.db.collection<Order>('orders').insertOne(this.omitUndefined({ ...order }));
    return order;
  }

  async getOrderById(id: string): Promise<Order | null> {
    const doc = await this.db
      .collection<Order>('orders')
      .findOne({ id }, { projection: { _id: 0 } });
    return this.stripId(doc);
  }

  async listOrdersByUser(userId: string): Promise<Order[]> {
    const docs = await this.db
      .collection<Order>('orders')
      .find({ user_id: userId }, { projection: { _id: 0 } })
      .sort({ created_at: -1 })
      .toArray();
    return docs.map((d) => this.stripId(d)!);
  }

  async listActiveOrders(): Promise<Order[]> {
    const docs = await this.db
      .collection<Order>('orders')
      .find({ status: { $nin: ['DELIVERED', 'CANCELLED'] } }, { projection: { _id: 0 } })
      .toArray();
    return docs.map((d) => this.stripId(d)!);
  }

  async updateOrder(order: Order): Promise<Order> {
    await this.db
      .collection<Order>('orders')
      .updateOne({ id: order.id }, { $set: this.omitUndefined({ ...order }) });
    return order;
  }

  async getChatSession(id: string, userId: string): Promise<ChatSession | null> {
    const doc = await this.db
      .collection<ChatSession>('chat_sessions')
      .findOne({ id, user_id: userId }, { projection: { _id: 0 } });
    return this.stripId(doc);
  }

  async listChatSessions(userId: string): Promise<ChatSession[]> {
    const docs = await this.db
      .collection<ChatSession>('chat_sessions')
      .find({ user_id: userId }, { projection: { _id: 0 } })
      .sort({ updated_at: -1 })
      .toArray();
    return docs as ChatSession[];
  }

  async saveChatSession(session: ChatSession): Promise<ChatSession> {
    await this.db
      .collection<ChatSession>('chat_sessions')
      .updateOne(
        { id: session.id, user_id: session.user_id },
        { $set: session },
        { upsert: true },
      );
    return session;
  }

  async createGroupOrder(group: GroupOrder): Promise<GroupOrder> {
    await this.db.collection<GroupOrder>('group_orders').insertOne({ ...group });
    return group;
  }

  async getGroupOrder(code: string): Promise<GroupOrder | null> {
    const doc = await this.db
      .collection<GroupOrder>('group_orders')
      .findOne({ code }, { projection: { _id: 0 } });
    return this.stripId(doc);
  }

  async saveGroupOrder(group: GroupOrder): Promise<GroupOrder> {
    await this.db
      .collection<GroupOrder>('group_orders')
      .updateOne({ code: group.code }, { $set: group }, { upsert: true });
    return group;
  }

  async createSupportTicket(ticket: SupportTicket): Promise<SupportTicket> {
    await this.db
      .collection<SupportTicket>('support_tickets')
      .insertOne(this.omitUndefined({ ...ticket }));
    return ticket;
  }

  async getSupportTicketById(id: string): Promise<SupportTicket | null> {
    const doc = await this.db
      .collection<SupportTicket>('support_tickets')
      .findOne({ id }, { projection: { _id: 0 } });
    return this.stripId(doc);
  }

  async listSupportTicketsByUser(userId: string): Promise<SupportTicket[]> {
    const docs = await this.db
      .collection<SupportTicket>('support_tickets')
      .find({ user_id: userId }, { projection: { _id: 0 } })
      .sort({ created_at: -1 })
      .toArray();
    return docs.map((d) => this.stripId(d)!);
  }
}
