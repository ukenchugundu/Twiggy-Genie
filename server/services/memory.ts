import type { Order } from '../../shared/types.js';
import type { Store } from '../db/store.js';
import { resolveCityInfo } from '../utils/geo.js';
import { getLiveWeatherForecast, type WeatherForecast } from './weather.js';

export interface UserPreferenceSummary {
  total_orders: number;
  favorite_restaurants: Array<{ restaurant_id: string; restaurant_name: string; count: number }>;
  favorite_dishes: Array<{
    dish_id: string;
    dish_name: string;
    restaurant_id: string;
    restaurant_name: string;
    count: number;
  }>;
  avg_spice_level: number | null;
  last_order: {
    id: string;
    restaurant_name: string;
    items: string[];
    total: number;
    created_at: string;
  } | null;
}

export async function getUserPreferenceMemory(
  store: Store,
  userId: string,
): Promise<UserPreferenceSummary> {
  const orders = (await store.listOrdersByUser(userId)).filter(
    (o: Order) => o.status !== 'CANCELLED',
  );
  if (orders.length === 0) {
    return {
      total_orders: 0,
      favorite_restaurants: [],
      favorite_dishes: [],
      avg_spice_level: null,
      last_order: null,
    };
  }

  const restCounts = new Map<string, { restaurant_id: string; restaurant_name: string; count: number }>();
  const dishCounts = new Map<
    string,
    { dish_id: string; dish_name: string; restaurant_id: string; restaurant_name: string; count: number }
  >();
  let spiceSum = 0;
  let spiceCount = 0;

  for (const order of orders) {
    const r = restCounts.get(order.restaurant_id);
    if (r) r.count++;
    else {
      restCounts.set(order.restaurant_id, {
        restaurant_id: order.restaurant_id,
        restaurant_name: order.restaurant_name,
        count: 1,
      });
    }

    for (const item of order.items) {
      spiceSum += item.spice_level * item.quantity;
      spiceCount += item.quantity;
      const d = dishCounts.get(item.dish_id);
      if (d) d.count += item.quantity;
      else {
        dishCounts.set(item.dish_id, {
          dish_id: item.dish_id,
          dish_name: item.dish_name,
          restaurant_id: item.restaurant_id,
          restaurant_name: item.restaurant_name,
          count: item.quantity,
        });
      }
    }
  }

  const favorite_restaurants = [...restCounts.values()]
    .sort((a, b) => b.count - a.count)
    .slice(0, 3);
  const favorite_dishes = [...dishCounts.values()].sort((a, b) => b.count - a.count).slice(0, 5);
  const latest = orders[0];

  return {
    total_orders: orders.length,
    favorite_restaurants,
    favorite_dishes,
    avg_spice_level: spiceCount > 0 ? Number((spiceSum / spiceCount).toFixed(1)) : null,
    last_order: {
      id: latest.id,
      restaurant_name: latest.restaurant_name,
      items: latest.items.map((i) => `${i.quantity}x ${i.dish_name}`),
      total: latest.total,
      created_at: latest.created_at,
    },
  };
}

export async function getContextualMealSuggestions(
  city: string,
  weatherMode?: string,
  lat?: number,
  lng?: number,
): Promise<{
  time_of_day: string;
  ist_hour: number;
  weather_hint: string;
  suggestions: string[];
  forecast: WeatherForecast;
}> {
  const istString = new Date().toLocaleString('en-US', {
    timeZone: 'Asia/Kolkata',
    hour12: false,
    hour: 'numeric',
  });
  const hour = Number(istString) % 24;
  let time_of_day = 'dinner';
  let suggestions: string[] = ['Biryani', 'North Indian', 'Desserts'];

  if (hour >= 6 && hour < 11) {
    time_of_day = 'breakfast';
    suggestions = ['South Indian', 'Healthy', 'Idli & Dosa'];
  } else if (hour >= 11 && hour < 16) {
    time_of_day = 'lunch';
    suggestions = ['North Indian', 'Biryani', 'Healthy'];
  } else if (hour >= 16 && hour < 19) {
    time_of_day = 'evening_snacks';
    suggestions = ['Street Food', 'South Indian', 'Desserts'];
  } else if (hour >= 22 || hour < 6) {
    time_of_day = 'late_night';
    suggestions = ['Biryani', 'Chinese', 'Desserts'];
  }

  const coords = resolveCityInfo(city);
  const forecast = await getLiveWeatherForecast(
    coords.city,
    lat ?? coords.lat,
    lng ?? coords.lng,
    weatherMode,
  );

  let weather_hint = `${forecast.summary} in ${forecast.city}`;
  if (forecast.category === 'rainy') {
    weather_hint = `${forecast.summary} in ${forecast.city} — hot spicy comfort food & crispy snacks fit great`;
    suggestions = ['Street Food', 'South Indian', 'Biryani'];
  } else if (forecast.category === 'hot') {
    weather_hint = `${forecast.summary} in ${forecast.city} — light bowls & cool desserts fit great`;
    suggestions = ['Healthy', 'Desserts', 'South Indian'];
  } else if (forecast.category === 'cool') {
    weather_hint = `${forecast.summary} in ${forecast.city} — rich curries & warm biryani fit great`;
    suggestions = ['North Indian', 'Biryani', 'Chinese'];
  }

  return { time_of_day, ist_hour: hour, weather_hint, suggestions, forecast };
}
