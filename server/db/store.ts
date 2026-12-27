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

export interface Store {
  kind: 'mongodb' | 'sqlite';
  init(): Promise<void>;
  close(): Promise<void>;

  // Catalog
  countRestaurants(): Promise<number>;
  countDishes(): Promise<number>;
  seedCatalog(restaurants: Restaurant[], dishes: Dish[]): Promise<void>;
  getAllRestaurants(): Promise<Restaurant[]>;
  getRestaurantById(id: string): Promise<Restaurant | null>;
  getAllDishes(): Promise<Dish[]>;
  getDishesByRestaurant(restaurantId: string): Promise<Dish[]>;
  getDishById(id: string): Promise<Dish | null>;

  // Users
  createUser(user: User): Promise<User>;
  getUserById(id: string): Promise<User | null>;
  getUserByEmail(email: string): Promise<User | null>;
  updateUser(id: string, patch: Partial<Omit<User, 'id' | 'created_at'>>): Promise<User | null>;

  // Carts
  getCart(userId: string): Promise<Cart>;
  saveCart(cart: Cart): Promise<Cart>;
  clearCart(userId: string): Promise<Cart>;

  // Confirmations
  createConfirmation(conf: OrderConfirmation): Promise<OrderConfirmation>;
  getConfirmation(confirmationId: string): Promise<OrderConfirmation | null>;
  markConfirmationUsed(confirmationId: string): Promise<boolean>;

  // Orders
  createOrder(order: Order): Promise<Order>;
  getOrderById(id: string): Promise<Order | null>;
  listOrdersByUser(userId: string): Promise<Order[]>;
  listActiveOrders(): Promise<Order[]>;
  updateOrder(order: Order): Promise<Order>;

  // Chat sessions
  getChatSession(id: string, userId: string): Promise<ChatSession | null>;
  listChatSessions(userId: string): Promise<ChatSession[]>;
  saveChatSession(session: ChatSession): Promise<ChatSession>;

  // Group orders (bonus)
  createGroupOrder(group: GroupOrder): Promise<GroupOrder>;
  getGroupOrder(code: string): Promise<GroupOrder | null>;
  saveGroupOrder(group: GroupOrder): Promise<GroupOrder>;

  // Customer relationship & support tickets
  createSupportTicket(ticket: SupportTicket): Promise<SupportTicket>;
  getSupportTicketById(id: string): Promise<SupportTicket | null>;
  listSupportTicketsByUser(userId: string): Promise<SupportTicket[]>;
}
