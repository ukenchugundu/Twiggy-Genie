import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import type { Dish, Restaurant } from '../../shared/types.js';
import type { Store } from './store.js';
import { config } from '../config.js';
import { MongoStore } from './mongoStore.js';
import { SqliteStore } from './sqliteStore.js';

export function resolveDatasetDir(): string {
  const candidates = [
    join(process.cwd(), 'data', '1797832421911-twiggy_genie_v1', 'twiggy_genie_v1'),
    join(process.cwd(), 'data', 'twiggy_genie_v1'),
    join(process.cwd(), 'data'),
  ];
  for (const dir of candidates) {
    if (existsSync(join(dir, 'restaurants.json')) && existsSync(join(dir, 'dishes.json'))) {
      return dir;
    }
  }
  throw new Error(
    `Dataset files (restaurants.json, dishes.json) not found in ${candidates.join(', ')}`,
  );
}

export function loadDatasetFiles(): { restaurants: Restaurant[]; dishes: Dish[] } {
  const dir = resolveDatasetDir();
  const restaurants = JSON.parse(readFileSync(join(dir, 'restaurants.json'), 'utf8')) as Restaurant[];
  const dishes = JSON.parse(readFileSync(join(dir, 'dishes.json'), 'utf8')) as Dish[];
  return { restaurants, dishes };
}

export async function ensureSeeded(store: Store, force = false): Promise<{
  seeded: boolean;
  restaurants: number;
  dishes: number;
}> {
  const [restCount, dishCount] = await Promise.all([
    store.countRestaurants(),
    store.countDishes(),
  ]);
  if (!force && restCount === 120 && dishCount === 3000) {
    return { seeded: false, restaurants: restCount, dishes: dishCount };
  }
  const { restaurants, dishes } = loadDatasetFiles();
  await store.seedCatalog(restaurants, dishes);
  return { seeded: true, restaurants: restaurants.length, dishes: dishes.length };
}

export async function createConfiguredStore(): Promise<Store> {
  if (config.mongodbUri) {
    const store = new MongoStore(config.mongodbUri);
    await store.init();
    return store;
  }
  const sqlitePath = process.env.SQLITE_PATH || join(process.cwd(), 'data', 'twiggy.db');
  const store = new SqliteStore(sqlitePath);
  await store.init();
  return store;
}

if (import.meta.url === `file://${process.argv[1].replace(/\\/g, '/')}` || process.argv[1]?.endsWith('seed.ts')) {
  (async () => {
    const store = await createConfiguredStore();
    try {
      const res = await ensureSeeded(store, true);
      console.log(`Seeded (${store.kind}): ${res.restaurants} restaurants, ${res.dishes} dishes.`);
    } finally {
      await store.close();
    }
  })().catch((err) => {
    console.error('Seed failed:', err);
    process.exit(1);
  });
}
