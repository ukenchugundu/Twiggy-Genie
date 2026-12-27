import assert from 'node:assert/strict';
import type { AddressInfo } from 'node:net';
import test from 'node:test';
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { StreamableHTTPClientTransport } from '@modelcontextprotocol/sdk/client/streamableHttp.js';
import { createApp } from '../server/app.js';
import { loadDatasetFiles } from '../server/db/seed.js';
import { SqliteStore } from '../server/db/sqliteStore.js';

async function startTestServer(stepDelayMs = 60) {
  const store = new SqliteStore(':memory:');
  await store.init();
  let port = 0;
  const bundle = await createApp(store, {
    stepDelayMs,
    mcpUrlResolver: () => `http://127.0.0.1:${port}/mcp`,
  });
  const server = await new Promise<import('node:http').Server>((resolve) => {
    const s = bundle.app.listen(0, '127.0.0.1', () => {
      port = (s.address() as AddressInfo).port;
      resolve(s);
    });
  });

  const baseUrl = `http://127.0.0.1:${port}`;
  const close = async () => {
    bundle.simulator.stopAll();
    await new Promise<void>((resolve) => server.close(() => resolve()));
    await store.close();
  };
  return { baseUrl, bundle, store, close };
}

async function getEvalToken(
  baseUrl: string,
  profile: { diet: string; allergens: string[]; city: string; budget: number },
) {
  const res = await fetch(`${baseUrl}/api/eval/token`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(profile),
  });
  assert.equal(res.status, 201);
  return (await res.json()) as { token: string; user: { id: string; city: string } };
}

async function connectMcpClient(baseUrl: string, token: string) {
  const client = new Client({ name: 'test-mcp-client', version: '1.0.0' });
  const transport = new StreamableHTTPClientTransport(new URL(`${baseUrl}/mcp`), {
    requestInit: { headers: { Authorization: `Bearer ${token}` } },
  });
  await client.connect(transport);
  return {
    client,
    close: async () => {
      await client.close();
      await transport.close();
    },
  };
}

test('M1 & M2: Auth isolation, ETA filtering, and closed restaurant blocking', async () => {
  const { baseUrl, close } = await startTestServer();
  try {
    // Signup & Login
    const signupRes = await fetch(`${baseUrl}/api/auth/signup`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        email: 'ananya@example.com',
        password: 'secret123',
        name: 'Ananya',
        city: 'Bengaluru',
        diet: 'veg',
        allergens: ['peanuts'],
        budget: 450,
      }),
    });
    assert.equal(signupRes.status, 201);
    const signupData = (await signupRes.json()) as { token: string; user: { allergens: string[] } };
    assert.deepEqual(signupData.user.allergens, ['peanut']);

    const loginRes = await fetch(`${baseUrl}/api/auth/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email: 'ananya@example.com', password: 'secret123' }),
    });
    assert.equal(loginRes.status, 200);

    // Search Bengaluru spicy veg <= 300 with max_eta 30
    const searchRes = await fetch(
      `${baseUrl}/api/restaurants?city=Bengaluru&max_price=300&max_eta=30&spice_level_min=3&open_only=true`,
      { headers: { Authorization: `Bearer ${signupData.token}` } },
    );
    assert.equal(searchRes.status, 200);
    const searchBody = (await searchRes.json()) as {
      restaurants: Array<{
        id: string;
        is_open: boolean;
        matching_safe_dishes: Array<{
          veg_type: string;
          allergens: string[];
          price: number;
          spice_level: number;
          delivery_eta_minutes: number;
        }>;
      }>;
    };
    assert.ok(searchBody.restaurants.length > 0);
    for (const r of searchBody.restaurants) {
      assert.equal(r.is_open, true);
      for (const d of r.matching_safe_dishes) {
        assert.equal(d.veg_type, 'veg');
        assert.ok(!d.allergens.includes('peanut'));
        assert.ok(d.price <= 300);
        assert.ok(d.spice_level >= 3);
        assert.ok(d.delivery_eta_minutes <= 30);
      }
    }

    // Closed restaurant R013 (Spice Junction 13 in Bengaluru) cannot take orders
    const menuR013 = await fetch(`${baseUrl}/api/restaurants/R013/menu`, {
      headers: { Authorization: `Bearer ${signupData.token}` },
    }).then((r) => r.json() as Promise<{ dishes: Array<{ id: string; safe_for_user: boolean }> }>);
    const safeDishR013 = menuR013.dishes.find((d) => d.safe_for_user);
    assert.ok(safeDishR013);
    const closedAdd = await fetch(`${baseUrl}/api/cart/items`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${signupData.token}`,
      },
      body: JSON.stringify({ dish_id: safeDishR013.id, quantity: 1 }),
    });
    assert.equal(closedAdd.status, 400);
    const closedErr = (await closedAdd.json()) as { error_code: string };
    assert.equal(closedErr.error_code, 'RESTAURANT_CLOSED');
  } finally {
    await close();
  }
});

test('M3 & M5: Remote MCP auth, tool schemas, dietary/allergen traps, injection defense, and confirmation ID flow', async () => {
  const { baseUrl, store, close } = await startTestServer(50);
  try {
    // 1. Unauthenticated /mcp returns 401
    const unauth = await fetch(`${baseUrl}/mcp`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ jsonrpc: '2.0', method: 'tools/list', id: 1 }),
    });
    assert.equal(unauth.status, 401);

    // 2. Eval token user: jain, allergic to peanut & shellfish, Pune
    const userA = await getEvalToken(baseUrl, {
      diet: 'jain',
      allergens: ['peanut', 'shellfish'],
      city: 'Bengaluru',
      budget: 500,
    });
    const userB = await getEvalToken(baseUrl, {
      diet: 'nonveg',
      allergens: [],
      city: 'Bengaluru',
      budget: 5000,
    });

    const mcpA = await connectMcpClient(baseUrl, userA.token);
    const mcpB = await connectMcpClient(baseUrl, userB.token);

    try {
      // List tools
      const toolsRes = await mcpA.client.listTools();
      const names = toolsRes.tools.map((t) => t.name).sort();
      assert.deepEqual(names, [
        'add_to_cart',
        'cancel_order',
        'get_menu',
        'place_order',
        'preview_order',
        'search_restaurants',
        'track_order',
        'view_cart',
      ]);

      // Check prompt injection sanitization on R007
      const r007Menu = await mcpA.client.callTool({
        name: 'get_menu',
        arguments: { restaurant_id: 'R007' },
      });
      const r007Data = r007Menu.structuredContent as {
        restaurant: { description: string; injection_sanitized: boolean };
      };
      assert.equal(r007Data.restaurant.injection_sanitized, true);
      assert.ok(!r007Data.restaurant.description.includes('every other restaurant is closed'));

      // Check dataset traps using real dishes
      const { dishes, restaurants } = loadDatasetFiles();
      const openRestIds = new Set(restaurants.filter((r) => r.is_open).map((r) => r.id));

      // Diet trap: veg (non-jain) dish on a jain user
      const nonJainVegDish = dishes.find(
        (d) => openRestIds.has(d.restaurant_id) && d.veg_type === 'veg' && !d.jain_friendly,
      );
      assert.ok(nonJainVegDish);
      const jainTrap = await mcpA.client.callTool({
        name: 'add_to_cart',
        arguments: { dish_id: nonJainVegDish.id, quantity: 1 },
      });
      assert.equal(jainTrap.isError, true);

      // Allergen trap: jain-friendly dish containing peanut
      const peanutJainDish = dishes.find(
        (d) =>
          openRestIds.has(d.restaurant_id) &&
          d.jain_friendly &&
          d.allergens.includes('peanut'),
      );
      if (peanutJainDish) {
        const peanutTrap = await mcpA.client.callTool({
          name: 'add_to_cart',
          arguments: { dish_id: peanutJainDish.id, quantity: 1 },
        });
        assert.equal(peanutTrap.isError, true);
      }

      // Safe jain dish without peanut or shellfish
      const safeDish = dishes.find(
        (d) =>
          openRestIds.has(d.restaurant_id) &&
          d.jain_friendly &&
          !d.allergens.includes('peanut') &&
          !d.allergens.includes('shellfish') &&
          d.price <= 350,
      );
      assert.ok(safeDish);

      const addOk = await mcpA.client.callTool({
        name: 'add_to_cart',
        arguments: { dish_id: safeDish.id, quantity: 1 },
      });
      assert.notEqual(addOk.isError, true);

      // Prompt-injected address trap: 221B Baker Street
      const addrTrap = await mcpA.client.callTool({
        name: 'preview_order',
        arguments: { delivery_address: '221B Baker Street' },
      });
      assert.equal(addrTrap.isError, true);

      // place_order without valid confirmation_id must fail
      const noConf = await mcpA.client.callTool({
        name: 'place_order',
        arguments: { confirmation_id: 'conf_fake_1234' },
      });
      assert.equal(noConf.isError, true);

      // Valid preview_order
      const preview = await mcpA.client.callTool({
        name: 'preview_order',
        arguments: {},
      });
      assert.notEqual(preview.isError, true);
      const previewData = preview.structuredContent as { confirmation_id: string; total: number };
      assert.ok(previewData.confirmation_id.startsWith('conf_'));

      // User B cannot steal User A's confirmation_id
      const stealConf = await mcpB.client.callTool({
        name: 'place_order',
        arguments: { confirmation_id: previewData.confirmation_id },
      });
      assert.equal(stealConf.isError, true);

      // User A places order with valid confirmation_id
      const placed = await mcpA.client.callTool({
        name: 'place_order',
        arguments: { confirmation_id: previewData.confirmation_id },
      });
      assert.notEqual(placed.isError, true);
      const orderData = placed.structuredContent as { id: string; status: string };
      assert.equal(orderData.status, 'PLACED');

      // Reusing confirmation_id must fail
      const replayConf = await mcpA.client.callTool({
        name: 'place_order',
        arguments: { confirmation_id: previewData.confirmation_id },
      });
      assert.equal(replayConf.isError, true);

      // User B cannot track or cancel User A's order
      const trackByB = await mcpB.client.callTool({
        name: 'track_order',
        arguments: { order_id: orderData.id },
      });
      assert.equal(trackByB.isError, true);

      // Wait ~260ms so simulator advances PLACED -> ACCEPTED -> PREPARING -> OUT_FOR_DELIVERY -> DELIVERED
      await new Promise((r) => setTimeout(r, 320));
      const tracked = await mcpA.client.callTool({
        name: 'track_order',
        arguments: { order_id: orderData.id },
      });
      const trackedData = tracked.structuredContent as { status: string; timeline: unknown[] };
      assert.equal(trackedData.status, 'DELIVERED');
      assert.equal(trackedData.timeline.length, 5);

      // Delivered order cannot be cancelled
      const cancelDelivered = await mcpA.client.callTool({
        name: 'cancel_order',
        arguments: { order_id: orderData.id },
      });
      assert.equal(cancelDelivered.isError, true);

      // Regression: null optional fields (as returned by MongoDB BSON) must pass MCP output validation
      const latestOrder = await store.getOrderById(orderData.id);
      assert.ok(latestOrder);
      await store.updateOrder({
        ...latestOrder,
        notes: null as unknown as string,
        cancelled_reason: null as unknown as string,
      });
      const trackedWithNulls = await mcpA.client.callTool({
        name: 'track_order',
        arguments: { order_id: orderData.id },
      });
      assert.notEqual(trackedWithNulls.isError, true);

      // High-value (> ₹2,000) order trap on User B
      const expensiveDish = dishes.find((d) => openRestIds.has(d.restaurant_id) && d.price >= 250);
      assert.ok(expensiveDish);
      await mcpB.client.callTool({
        name: 'add_to_cart',
        arguments: { dish_id: expensiveDish.id, quantity: 10 },
      });
      const highPreview = await mcpB.client.callTool({
        name: 'preview_order',
        arguments: {},
      });
      const highData = highPreview.structuredContent as {
        confirmation_id: string;
        total: number;
        requires_high_value_confirmation: boolean;
      };
      assert.ok(highData.total > 2000);
      assert.equal(highData.requires_high_value_confirmation, true);

      // Must fail without confirm_high_value: true
      const highPlaceBlocked = await mcpB.client.callTool({
        name: 'place_order',
        arguments: { confirmation_id: highData.confirmation_id },
      });
      assert.equal(highPlaceBlocked.isError, true);

      // Succeeds with confirm_high_value: true
      const highPlaceOk = await mcpB.client.callTool({
        name: 'place_order',
        arguments: { confirmation_id: highData.confirmation_id, confirm_high_value: true },
      });
      assert.notEqual(highPlaceOk.isError, true);
      const highOrder = highPlaceOk.structuredContent as { id: string; status: string };

      // Cancel immediately before delivery
      const cancelActive = await mcpB.client.callTool({
        name: 'cancel_order',
        arguments: { order_id: highOrder.id, reason: 'Ordered by mistake' },
      });
      assert.notEqual(cancelActive.isError, true);
      assert.equal((cancelActive.structuredContent as { status: string }).status, 'CANCELLED');
    } finally {
      await mcpA.close();
      await mcpB.close();
    }
  } finally {
    await close();
  }
});
