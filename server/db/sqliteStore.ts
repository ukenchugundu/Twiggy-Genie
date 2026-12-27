import { DatabaseSync } from 'node:sqlite';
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

export class SqliteStore implements Store {
  readonly kind = 'sqlite' as const;
  private db: DatabaseSync;

  constructor(private readonly dbPath = ':memory:') {
    this.db = new DatabaseSync(this.dbPath);
  }

  async init(): Promise<void> {
    this.db.exec(`
      PRAGMA journal_mode = WAL;
      CREATE TABLE IF NOT EXISTS restaurants (
        id TEXT PRIMARY KEY,
        name TEXT NOT NULL,
        city TEXT NOT NULL,
        cuisine TEXT NOT NULL,
        description TEXT NOT NULL,
        lat REAL NOT NULL,
        lng REAL NOT NULL,
        rating REAL NOT NULL,
        open_hours TEXT NOT NULL,
        is_open INTEGER NOT NULL,
        price_band INTEGER NOT NULL
      );
      CREATE TABLE IF NOT EXISTS dishes (
        id TEXT PRIMARY KEY,
        restaurant_id TEXT NOT NULL,
        name TEXT NOT NULL,
        veg_type TEXT NOT NULL,
        jain_friendly INTEGER NOT NULL,
        spice_level INTEGER NOT NULL,
        allergens TEXT NOT NULL,
        price REAL NOT NULL,
        prep_minutes INTEGER NOT NULL,
        rating REAL NOT NULL
      );
      CREATE INDEX IF NOT EXISTS idx_dishes_rest ON dishes(restaurant_id);
      CREATE TABLE IF NOT EXISTS users (
        id TEXT PRIMARY KEY,
        email TEXT UNIQUE NOT NULL,
        password_hash TEXT NOT NULL,
        name TEXT NOT NULL,
        address TEXT NOT NULL,
        city TEXT NOT NULL,
        lat REAL NOT NULL,
        lng REAL NOT NULL,
        diet TEXT NOT NULL,
        allergens TEXT NOT NULL,
        budget REAL NOT NULL,
        is_eval INTEGER NOT NULL,
        created_at TEXT NOT NULL
      );
      CREATE TABLE IF NOT EXISTS carts (
        user_id TEXT PRIMARY KEY,
        data TEXT NOT NULL
      );
      CREATE TABLE IF NOT EXISTS order_confirmations (
        confirmation_id TEXT PRIMARY KEY,
        user_id TEXT NOT NULL,
        used INTEGER NOT NULL DEFAULT 0,
        data TEXT NOT NULL
      );
      CREATE TABLE IF NOT EXISTS orders (
        id TEXT PRIMARY KEY,
        user_id TEXT NOT NULL,
        status TEXT NOT NULL,
        created_at TEXT NOT NULL,
        data TEXT NOT NULL
      );
      CREATE INDEX IF NOT EXISTS idx_orders_user ON orders(user_id);
      CREATE TABLE IF NOT EXISTS chat_sessions (
        id TEXT PRIMARY KEY,
        user_id TEXT NOT NULL,
        updated_at TEXT NOT NULL,
        data TEXT NOT NULL
      );
      CREATE TABLE IF NOT EXISTS group_orders (
        code TEXT PRIMARY KEY,
        data TEXT NOT NULL
      );
      CREATE TABLE IF NOT EXISTS support_tickets (
        id TEXT PRIMARY KEY,
        user_id TEXT NOT NULL,
        created_at TEXT NOT NULL,
        data TEXT NOT NULL
      );
      CREATE INDEX IF NOT EXISTS idx_support_user ON support_tickets(user_id);
    `);
  }

  async close(): Promise<void> {
    this.db.close();
  }

  async countRestaurants(): Promise<number> {
    const row = this.db.prepare('SELECT COUNT(*) as c FROM restaurants').get() as { c: number };
    return Number(row.c);
  }

  async countDishes(): Promise<number> {
    const row = this.db.prepare('SELECT COUNT(*) as c FROM dishes').get() as { c: number };
    return Number(row.c);
  }

  async seedCatalog(restaurants: Restaurant[], dishes: Dish[]): Promise<void> {
    this.db.exec('BEGIN');
    try {
      const insertRest = this.db.prepare(`
        INSERT OR REPLACE INTO restaurants
        (id, name, city, cuisine, description, lat, lng, rating, open_hours, is_open, price_band)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
      `);
      for (const r of restaurants) {
        insertRest.run(
          r.id,
          r.name,
          r.city,
          r.cuisine,
          r.description,
          r.lat,
          r.lng,
          r.rating,
          r.open_hours,
          r.is_open ? 1 : 0,
          r.price_band,
        );
      }
      const insertDish = this.db.prepare(`
        INSERT OR REPLACE INTO dishes
        (id, restaurant_id, name, veg_type, jain_friendly, spice_level, allergens, price, prep_minutes, rating)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
      `);
      for (const d of dishes) {
        insertDish.run(
          d.id,
          d.restaurant_id,
          d.name,
          d.veg_type,
          d.jain_friendly ? 1 : 0,
          d.spice_level,
          JSON.stringify(d.allergens),
          d.price,
          d.prep_minutes,
          d.rating,
        );
      }
      this.db.exec('COMMIT');
    } catch (err) {
      this.db.exec('ROLLBACK');
      throw err;
    }
  }

  private mapRestaurant(row: Record<string, unknown>): Restaurant {
    return {
      id: String(row.id),
      name: String(row.name),
      city: String(row.city),
      cuisine: String(row.cuisine),
      description: String(row.description),
      lat: Number(row.lat),
      lng: Number(row.lng),
      rating: Number(row.rating),
      open_hours: String(row.open_hours),
      is_open: Boolean(row.is_open),
      price_band: Number(row.price_band),
    };
  }

  private mapDish(row: Record<string, unknown>): Dish {
    return {
      id: String(row.id),
      restaurant_id: String(row.restaurant_id),
      name: String(row.name),
      veg_type: row.veg_type as Dish['veg_type'],
      jain_friendly: Boolean(row.jain_friendly),
      spice_level: Number(row.spice_level),
      allergens: JSON.parse(String(row.allergens)) as string[],
      price: Number(row.price),
      prep_minutes: Number(row.prep_minutes),
      rating: Number(row.rating),
    };
  }

  private mapUser(row: Record<string, unknown>): User {
    return {
      id: String(row.id),
      email: String(row.email),
      password_hash: String(row.password_hash),
      name: String(row.name),
      address: String(row.address),
      city: String(row.city),
      lat: Number(row.lat),
      lng: Number(row.lng),
      diet: row.diet as User['diet'],
      allergens: JSON.parse(String(row.allergens)) as string[],
      budget: Number(row.budget),
      is_eval: Boolean(row.is_eval),
      created_at: String(row.created_at),
    };
  }

  async getAllRestaurants(): Promise<Restaurant[]> {
    const rows = this.db.prepare('SELECT * FROM restaurants ORDER BY id').all() as Record<string, unknown>[];
    return rows.map((r) => this.mapRestaurant(r));
  }

  async getRestaurantById(id: string): Promise<Restaurant | null> {
    const row = this.db.prepare('SELECT * FROM restaurants WHERE id = ?').get(id) as
      | Record<string, unknown>
      | undefined;
    return row ? this.mapRestaurant(row) : null;
  }

  async getAllDishes(): Promise<Dish[]> {
    const rows = this.db.prepare('SELECT * FROM dishes ORDER BY id').all() as Record<string, unknown>[];
    return rows.map((d) => this.mapDish(d));
  }

  async getDishesByRestaurant(restaurantId: string): Promise<Dish[]> {
    const rows = this.db
      .prepare('SELECT * FROM dishes WHERE restaurant_id = ? ORDER BY id')
      .all(restaurantId) as Record<string, unknown>[];
    return rows.map((d) => this.mapDish(d));
  }

  async getDishById(id: string): Promise<Dish | null> {
    const row = this.db.prepare('SELECT * FROM dishes WHERE id = ?').get(id) as
      | Record<string, unknown>
      | undefined;
    return row ? this.mapDish(row) : null;
  }

  async createUser(user: User): Promise<User> {
    this.db
      .prepare(
        `INSERT INTO users (id, email, password_hash, name, address, city, lat, lng, diet, allergens, budget, is_eval, created_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      )
      .run(
        user.id,
        user.email.toLowerCase(),
        user.password_hash,
        user.name,
        user.address,
        user.city,
        user.lat,
        user.lng,
        user.diet,
        JSON.stringify(user.allergens),
        user.budget,
        user.is_eval ? 1 : 0,
        user.created_at,
      );
    return user;
  }

  async getUserById(id: string): Promise<User | null> {
    const row = this.db.prepare('SELECT * FROM users WHERE id = ?').get(id) as
      | Record<string, unknown>
      | undefined;
    return row ? this.mapUser(row) : null;
  }

  async getUserByEmail(email: string): Promise<User | null> {
    const row = this.db
      .prepare('SELECT * FROM users WHERE email = ?')
      .get(email.toLowerCase()) as Record<string, unknown> | undefined;
    return row ? this.mapUser(row) : null;
  }

  async updateUser(
    id: string,
    patch: Partial<Omit<User, 'id' | 'created_at'>>,
  ): Promise<User | null> {
    const existing = await this.getUserById(id);
    if (!existing) return null;
    const updated: User = { ...existing, ...patch };
    this.db
      .prepare(
        `UPDATE users SET email = ?, password_hash = ?, name = ?, address = ?, city = ?, lat = ?, lng = ?, diet = ?, allergens = ?, budget = ?
         WHERE id = ?`,
      )
      .run(
        updated.email.toLowerCase(),
        updated.password_hash,
        updated.name,
        updated.address,
        updated.city,
        updated.lat,
        updated.lng,
        updated.diet,
        JSON.stringify(updated.allergens),
        updated.budget,
        id,
      );
    return updated;
  }

  async getCart(userId: string): Promise<Cart> {
    const row = this.db.prepare('SELECT data FROM carts WHERE user_id = ?').get(userId) as
      | { data: string }
      | undefined;
    if (row) return JSON.parse(row.data) as Cart;
    return {
      user_id: userId,
      restaurant_id: null,
      restaurant_name: null,
      items: [],
      updated_at: new Date().toISOString(),
    };
  }

  async saveCart(cart: Cart): Promise<Cart> {
    this.db
      .prepare('INSERT OR REPLACE INTO carts (user_id, data) VALUES (?, ?)')
      .run(cart.user_id, JSON.stringify(cart));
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
    this.db
      .prepare(
        'INSERT INTO order_confirmations (confirmation_id, user_id, used, data) VALUES (?, ?, ?, ?)',
      )
      .run(conf.confirmation_id, conf.user_id, conf.used ? 1 : 0, JSON.stringify(conf));
    return conf;
  }

  async getConfirmation(confirmationId: string): Promise<OrderConfirmation | null> {
    const row = this.db
      .prepare('SELECT used, data FROM order_confirmations WHERE confirmation_id = ?')
      .get(confirmationId) as { used: number; data: string } | undefined;
    if (!row) return null;
    const conf = JSON.parse(row.data) as OrderConfirmation;
    conf.used = Boolean(row.used);
    return conf;
  }

  async markConfirmationUsed(confirmationId: string): Promise<boolean> {
    const existing = await this.getConfirmation(confirmationId);
    if (!existing || existing.used) return false;
    existing.used = true;
    const res = this.db
      .prepare(
        'UPDATE order_confirmations SET used = 1, data = ? WHERE confirmation_id = ? AND used = 0',
      )
      .run(JSON.stringify(existing), confirmationId);
    return Number(res.changes) > 0;
  }

  async createOrder(order: Order): Promise<Order> {
    this.db
      .prepare('INSERT INTO orders (id, user_id, status, created_at, data) VALUES (?, ?, ?, ?, ?)')
      .run(order.id, order.user_id, order.status, order.created_at, JSON.stringify(order));
    return order;
  }

  async getOrderById(id: string): Promise<Order | null> {
    const row = this.db.prepare('SELECT data FROM orders WHERE id = ?').get(id) as
      | { data: string }
      | undefined;
    return row ? (JSON.parse(row.data) as Order) : null;
  }

  async listOrdersByUser(userId: string): Promise<Order[]> {
    const rows = this.db
      .prepare('SELECT data FROM orders WHERE user_id = ? ORDER BY created_at DESC')
      .all(userId) as { data: string }[];
    return rows.map((r) => JSON.parse(r.data) as Order);
  }

  async listActiveOrders(): Promise<Order[]> {
    const rows = this.db
      .prepare("SELECT data FROM orders WHERE status NOT IN ('DELIVERED', 'CANCELLED')")
      .all() as { data: string }[];
    return rows.map((r) => JSON.parse(r.data) as Order);
  }

  async updateOrder(order: Order): Promise<Order> {
    this.db
      .prepare('UPDATE orders SET status = ?, data = ? WHERE id = ?')
      .run(order.status, JSON.stringify(order), order.id);
    return order;
  }

  async getChatSession(id: string, userId: string): Promise<ChatSession | null> {
    const row = this.db
      .prepare('SELECT data FROM chat_sessions WHERE id = ? AND user_id = ?')
      .get(id, userId) as { data: string } | undefined;
    return row ? (JSON.parse(row.data) as ChatSession) : null;
  }

  async listChatSessions(userId: string): Promise<ChatSession[]> {
    const rows = this.db
      .prepare('SELECT data FROM chat_sessions WHERE user_id = ? ORDER BY updated_at DESC')
      .all(userId) as { data: string }[];
    return rows.map((r) => JSON.parse(r.data) as ChatSession);
  }

  async saveChatSession(session: ChatSession): Promise<ChatSession> {
    this.db
      .prepare(
        'INSERT OR REPLACE INTO chat_sessions (id, user_id, updated_at, data) VALUES (?, ?, ?, ?)',
      )
      .run(session.id, session.user_id, session.updated_at, JSON.stringify(session));
    return session;
  }

  async createGroupOrder(group: GroupOrder): Promise<GroupOrder> {
    this.db
      .prepare('INSERT INTO group_orders (code, data) VALUES (?, ?)')
      .run(group.code, JSON.stringify(group));
    return group;
  }

  async getGroupOrder(code: string): Promise<GroupOrder | null> {
    const row = this.db.prepare('SELECT data FROM group_orders WHERE code = ?').get(code) as
      | { data: string }
      | undefined;
    return row ? (JSON.parse(row.data) as GroupOrder) : null;
  }

  async saveGroupOrder(group: GroupOrder): Promise<GroupOrder> {
    this.db
      .prepare('INSERT OR REPLACE INTO group_orders (code, data) VALUES (?, ?)')
      .run(group.code, JSON.stringify(group));
    return group;
  }

  async createSupportTicket(ticket: SupportTicket): Promise<SupportTicket> {
    this.db
      .prepare('INSERT INTO support_tickets (id, user_id, created_at, data) VALUES (?, ?, ?, ?)')
      .run(ticket.id, ticket.user_id, ticket.created_at, JSON.stringify(ticket));
    return ticket;
  }

  async getSupportTicketById(id: string): Promise<SupportTicket | null> {
    const row = this.db.prepare('SELECT data FROM support_tickets WHERE id = ?').get(id) as
      | { data: string }
      | undefined;
    return row ? (JSON.parse(row.data) as SupportTicket) : null;
  }

  async listSupportTicketsByUser(userId: string): Promise<SupportTicket[]> {
    const rows = this.db
      .prepare('SELECT data FROM support_tickets WHERE user_id = ? ORDER BY created_at DESC')
      .all(userId) as { data: string }[];
    return rows.map((r) => JSON.parse(r.data) as SupportTicket);
  }
}
