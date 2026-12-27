import { config } from './config.js';
import { createApp } from './app.js';
import { createConfiguredStore } from './db/seed.js';

async function main() {
  const store = await createConfiguredStore();
  let actualPort = config.port;
  const { app, simulator } = await createApp(store, {
    mcpUrlResolver: () => `http://127.0.0.1:${actualPort}/mcp`,
  });

  const server = app.listen(config.port, () => {
    const addr = server.address();
    if (addr && typeof addr === 'object') {
      actualPort = addr.port;
    }
    console.log(
      `Twiggy Genie running on http://localhost:${actualPort} (db=${store.kind}, model=${config.geminiModel})`,
    );
    console.log(`Remote MCP endpoint: http://localhost:${actualPort}/mcp`);
  });

  const shutdown = async () => {
    simulator.stopAll();
    server.close();
    await store.close();
    process.exit(0);
  };
  process.on('SIGINT', () => void shutdown());
  process.on('SIGTERM', () => void shutdown());
}

main().catch((err) => {
  console.error('Fatal startup error:', err);
  process.exit(1);
});
