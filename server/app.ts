import { existsSync } from 'node:fs';
import { join } from 'node:path';
import cors from 'cors';
import express, { type Express } from 'express';
import { GenieAgent } from './agent/genie.js';
import { config } from './config.js';
import { ensureSeeded } from './db/seed.js';
import type { Store } from './db/store.js';
import { createMcpRouter } from './mcp/router.js';
import { createAuthRoutes } from './routes/auth.js';
import { createChatRouter } from './routes/chat.js';
import { createCommerceRouter } from './routes/commerce.js';
import { createCrmRouter } from './routes/crm.js';
import { createGroupOrdersRouter } from './routes/groupOrders.js';
import { createLocationRouter } from './routes/location.js';
import { AuthService } from './services/auth.js';
import { CommerceService } from './services/commerce.js';
import { CrmService } from './services/crm.js';
import { OrderSimulator } from './services/orderSimulator.js';

export interface AppBundle {
  app: Express;
  store: Store;
  authService: AuthService;
  commerce: CommerceService;
  simulator: OrderSimulator;
  genie: GenieAgent;
}

export async function createApp(
  store: Store,
  options: {
    stepDelayMs?: number;
    mcpUrlResolver?: () => string;
    seedOnStart?: boolean;
  } = {},
): Promise<AppBundle> {
  if (options.seedOnStart !== false) {
    await ensureSeeded(store);
  }

  const simulator = new OrderSimulator(store, options.stepDelayMs);
  await simulator.resumeActiveOrders();

  const authService = new AuthService(store);
  const commerce = new CommerceService(store, simulator);
  const crm = new CrmService(store);
  const genie = new GenieAgent(
    store,
    commerce,
    options.mcpUrlResolver ?? (() => `http://127.0.0.1:${config.port}/mcp`),
  );

  const app = express();
  app.use(
    cors({
      origin: config.corsOrigin === '*' ? true : config.corsOrigin.split(','),
      credentials: true,
      exposedHeaders: ['mcp-session-id'],
    }),
  );
  app.use(express.json({ limit: '2mb' }));

  app.get('/health', async (_req, res) => {
    const [restaurants, dishes] = await Promise.all([
      store.countRestaurants(),
      store.countDishes(),
    ]);
    res.json({
      status: 'ok',
      db: store.kind,
      restaurants,
      dishes,
      model: config.geminiModel,
    });
  });

  const { authRouter, evalRouter, profileRouter } = createAuthRoutes(authService);
  app.use('/api/auth', authRouter);
  app.use('/api/eval', evalRouter);
  app.use('/api/profile', profileRouter);
  app.use('/api/location', createLocationRouter());
  app.use('/api/crm', createCrmRouter(authService, crm));
  app.use('/api', createCommerceRouter(store, authService, commerce, simulator));
  app.use('/api/chat', createChatRouter(store, authService, genie));
  app.use('/api/group-orders', createGroupOrdersRouter(store, authService, commerce));
  app.use('/mcp', createMcpRouter(store, authService, commerce));

  // Serve built React frontend in production or when client/dist exists
  const clientDistDir = join(process.cwd(), 'client', 'dist');
  if (existsSync(join(clientDistDir, 'index.html'))) {
    app.use(express.static(clientDistDir));
    app.get('*', (req, res, next) => {
      if (req.path.startsWith('/api/') || req.path === '/mcp' || req.path === '/health') {
        next();
        return;
      }
      res.sendFile(join(clientDistDir, 'index.html'));
    });
  }

  return { app, store, authService, commerce, simulator, genie };
}
