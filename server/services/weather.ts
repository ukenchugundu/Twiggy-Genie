export type WeatherCategory = 'rainy' | 'hot' | 'cool' | 'pleasant';

export interface HourlyForecastSlot {
  time: string;
  temp_c: number;
  rain_prob: number;
  condition: string;
}

export interface WeatherForecast {
  city: string;
  source: 'open-meteo-live' | 'simulated' | 'fallback';
  temperature_c: number;
  feels_like_c: number;
  humidity_pct: number;
  wind_kmh: number;
  weather_code: number;
  condition: string;
  category: WeatherCategory;
  rain_probability_next_3h: number;
  next_3h_forecast: HourlyForecastSlot[];
  summary: string;
  updated_at: string;
}

const CACHE_TTL_MS = 10 * 60 * 1000;
const forecastCache = new Map<string, { expiresAt: number; data: WeatherForecast }>();

export function describeWmoCode(code: number): { condition: string; isRainy: boolean } {
  if (code === 0) return { condition: 'Clear Sky', isRainy: false };
  if (code <= 3) return { condition: 'Partly Cloudy', isRainy: false };
  if (code === 45 || code === 48) return { condition: 'Foggy / Misty', isRainy: false };
  if (code >= 51 && code <= 57) return { condition: 'Light Drizzle', isRainy: true };
  if (code >= 61 && code <= 67) return { condition: 'Rain', isRainy: true };
  if (code >= 71 && code <= 77) return { condition: 'Snow / Sleet', isRainy: false };
  if (code >= 80 && code <= 82) return { condition: 'Rain Showers', isRainy: true };
  if (code >= 95) return { condition: 'Thunderstorm', isRainy: true };
  return { condition: 'Cloudy', isRainy: false };
}

function classifyCategory(tempC: number, isRainy: boolean, rainProb: number): WeatherCategory {
  if (isRainy || rainProb >= 55) return 'rainy';
  if (tempC >= 32) return 'hot';
  if (tempC <= 20) return 'cool';
  return 'pleasant';
}

function buildSimulatedForecast(city: string, mode: string): WeatherForecast {
  const m = mode.trim().toLowerCase();
  const now = new Date().toISOString();
  if (m.includes('rain') || m.includes('monsoon')) {
    return {
      city,
      source: 'simulated',
      temperature_c: 23,
      feels_like_c: 24,
      humidity_pct: 86,
      wind_kmh: 18,
      weather_code: 61,
      condition: 'Light Rain (Simulated)',
      category: 'rainy',
      rain_probability_next_3h: 80,
      next_3h_forecast: [
        { time: '+1h', temp_c: 23, rain_prob: 80, condition: 'Light Rain' },
        { time: '+2h', temp_c: 22, rain_prob: 75, condition: 'Rain Showers' },
        { time: '+3h', temp_c: 22, rain_prob: 60, condition: 'Light Drizzle' },
      ],
      summary: '23°C · Light Rain (80% rain chance next 3h)',
      updated_at: now,
    };
  }
  if (m.includes('cool') || m.includes('winter')) {
    return {
      city,
      source: 'simulated',
      temperature_c: 17,
      feels_like_c: 16,
      humidity_pct: 58,
      wind_kmh: 14,
      weather_code: 2,
      condition: 'Cool & Breezy (Simulated)',
      category: 'cool',
      rain_probability_next_3h: 10,
      next_3h_forecast: [
        { time: '+1h', temp_c: 17, rain_prob: 10, condition: 'Partly Cloudy' },
        { time: '+2h', temp_c: 16, rain_prob: 10, condition: 'Partly Cloudy' },
        { time: '+3h', temp_c: 15, rain_prob: 15, condition: 'Clear Sky' },
      ],
      summary: '17°C · Cool & Breezy (10% rain chance next 3h)',
      updated_at: now,
    };
  }
  if (m.includes('hot')) {
    return {
      city,
      source: 'simulated',
      temperature_c: 35,
      feels_like_c: 38,
      humidity_pct: 62,
      wind_kmh: 11,
      weather_code: 0,
      condition: 'Hot & Sunny (Simulated)',
      category: 'hot',
      rain_probability_next_3h: 5,
      next_3h_forecast: [
        { time: '+1h', temp_c: 35, rain_prob: 5, condition: 'Clear Sky' },
        { time: '+2h', temp_c: 34, rain_prob: 5, condition: 'Clear Sky' },
        { time: '+3h', temp_c: 32, rain_prob: 10, condition: 'Partly Cloudy' },
      ],
      summary: '35°C · Hot & Sunny (5% rain chance next 3h)',
      updated_at: now,
    };
  }
  return {
    city,
    source: 'fallback',
    temperature_c: 26,
    feels_like_c: 27,
    humidity_pct: 60,
    wind_kmh: 10,
    weather_code: 1,
    condition: 'Pleasant',
    category: 'pleasant',
    rain_probability_next_3h: 15,
    next_3h_forecast: [
      { time: '+1h', temp_c: 26, rain_prob: 15, condition: 'Partly Cloudy' },
      { time: '+2h', temp_c: 25, rain_prob: 15, condition: 'Partly Cloudy' },
      { time: '+3h', temp_c: 24, rain_prob: 10, condition: 'Clear Sky' },
    ],
    summary: '26°C · Pleasant (15% rain chance next 3h)',
    updated_at: now,
  };
}

export async function getLiveWeatherForecast(
  city: string,
  lat: number,
  lng: number,
  weatherMode?: string,
): Promise<WeatherForecast> {
  const mode = (weatherMode ?? 'auto').trim().toLowerCase();
  if (mode && mode !== 'auto' && mode !== 'live') {
    return buildSimulatedForecast(city, mode);
  }

  const cacheKey = `${city.toLowerCase()}:${lat.toFixed(2)}:${lng.toFixed(2)}`;
  const cached = forecastCache.get(cacheKey);
  if (cached && cached.expiresAt > Date.now()) {
    return cached.data;
  }

  try {
    const url =
      `https://api.open-meteo.com/v1/forecast?latitude=${lat}&longitude=${lng}` +
      `&current=temperature_2m,apparent_temperature,relative_humidity_2m,precipitation,weather_code,wind_speed_10m` +
      `&hourly=temperature_2m,precipitation_probability,weather_code&forecast_days=1&timezone=Asia%2FKolkata`;

    const res = await fetch(url, { signal: AbortSignal.timeout(3500) });
    if (!res.ok) throw new Error(`Open-Meteo HTTP ${res.status}`);

    const json = (await res.json()) as {
      current?: {
        time?: string;
        temperature_2m?: number;
        apparent_temperature?: number;
        relative_humidity_2m?: number;
        precipitation?: number;
        weather_code?: number;
        wind_speed_10m?: number;
      };
      hourly?: {
        time?: string[];
        temperature_2m?: number[];
        precipitation_probability?: number[];
        weather_code?: number[];
      };
    };

    const curr = json.current ?? {};
    const tempC = Math.round(curr.temperature_2m ?? 26);
    const feelsC = Math.round(curr.apparent_temperature ?? tempC);
    const humidity = Math.round(curr.relative_humidity_2m ?? 60);
    const wind = Math.round(curr.wind_speed_10m ?? 10);
    const code = Number(curr.weather_code ?? 1);
    const wmo = describeWmoCode(code);

    const times = json.hourly?.time ?? [];
    const temps = json.hourly?.temperature_2m ?? [];
    const probs = json.hourly?.precipitation_probability ?? [];
    const codes = json.hourly?.weather_code ?? [];

    const currHourPrefix = (curr.time ?? '').slice(0, 13);
    let startIdx = times.findIndex((t) => t.startsWith(currHourPrefix));
    if (startIdx < 0) startIdx = 0;

    const next3h: HourlyForecastSlot[] = [];
    for (let offset = 1; offset <= 3; offset++) {
      const idx = startIdx + offset;
      if (idx >= times.length) break;
      const slotWmo = describeWmoCode(Number(codes[idx] ?? code));
      next3h.push({
        time: times[idx].slice(11, 16),
        temp_c: Math.round(temps[idx] ?? tempC),
        rain_prob: Math.round(probs[idx] ?? 0),
        condition: slotWmo.condition,
      });
    }

    const maxRainProb =
      next3h.length > 0 ? Math.max(...next3h.map((s) => s.rain_prob)) : curr.precipitation ? 70 : 10;
    const category = classifyCategory(tempC, wmo.isRainy || (curr.precipitation ?? 0) > 0.2, maxRainProb);

    const forecast: WeatherForecast = {
      city,
      source: 'open-meteo-live',
      temperature_c: tempC,
      feels_like_c: feelsC,
      humidity_pct: humidity,
      wind_kmh: wind,
      weather_code: code,
      condition: wmo.condition,
      category,
      rain_probability_next_3h: maxRainProb,
      next_3h_forecast: next3h,
      summary: `${tempC}°C · ${wmo.condition} (Rain ${maxRainProb}% next 3h)`,
      updated_at: new Date().toISOString(),
    };

    forecastCache.set(cacheKey, { expiresAt: Date.now() + CACHE_TTL_MS, data: forecast });
    return forecast;
  } catch {
    return buildSimulatedForecast(city, 'pleasant');
  }
}
