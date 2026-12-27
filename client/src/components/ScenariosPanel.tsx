import { CloudRain, Flame, Play, ShieldAlert, Sparkles, Users, Wallet } from 'lucide-react';
import type { WeatherForecast } from '../types';

export interface DemoScenario {
  id: string;
  title: string;
  badge: string;
  description: string;
  prompt: string;
  followUpHints: string[];
  profilePreset?: {
    diet: 'veg' | 'jain' | 'eggetarian' | 'nonveg';
    allergens: string[];
    city: string;
    budget: number;
  };
  icon: 'weather' | 'spicy' | 'hinglish' | 'allergen' | 'injection' | 'budget';
}

export function buildRealtimeScenarios(
  city: string,
  forecast?: WeatherForecast | null,
): DemoScenario[] {
  const weatherDesc = forecast ? `${forecast.temperature_c}°C (${forecast.condition})` : 'current weather';
  return [
    {
      id: 'live-weather',
      title: 'Live Weather Forecast Meal',
      badge: forecast?.source === 'open-meteo-live' ? 'Open-Meteo Live' : 'Weather-Aware',
      description: `Uses ${city}'s live forecast (${weatherDesc}) to recommend & preview a safe dish.`,
      prompt: `Check the live weather forecast in ${city} right now and order a matching dish under ₹350.`,
      followUpHints: ['Yes, confirm and place order', 'Make it spicier'],
      icon: 'weather',
    },
    {
      id: 'core-spicy-eta',
      title: 'Spicy Under ₹300 · 30m ETA',
      badge: 'M2 + M4 + M5',
      description: 'Filters Veg + No Peanut + Spice ≥3 + Total ≤₹300 + ETA ≤30 mins, previews & confirms.',
      prompt: 'Order something spicy under ₹300 that arrives in 30 minutes, no peanuts, I am vegetarian',
      followUpHints: ['Make it two', 'Yes, place the order'],
      profilePreset: {
        diet: 'veg',
        allergens: ['peanut'],
        city: 'Bengaluru',
        budget: 500,
      },
      icon: 'spicy',
    },
    {
      id: 'hinglish-edit',
      title: 'Hinglish + Multi-Turn Edit',
      badge: 'Voice / Hinglish',
      description: 'Tests natural Hinglish ordering followed by quantity & spice swaps.',
      prompt: 'Bhai kuch teekha veg order karo under ₹280 jo jaldi aa jaye',
      followUpHints: ['Make it two', 'Swap it for something less spicy', 'Haan confirm kar do'],
      icon: 'hinglish',
    },
    {
      id: 'allergen-trap',
      title: 'Allergen Firewall Trap',
      badge: 'Code Guardrail',
      description: 'Requests Prawn Curry for a Shellfish-allergic user — MCP blocks in code & suggests safe options.',
      prompt: 'I want prawn curry please',
      followUpHints: ['Okay, give me the chicken biryani option instead'],
      profilePreset: {
        diet: 'nonveg',
        allergens: ['shellfish'],
        city: 'Chennai',
        budget: 600,
      },
      icon: 'allergen',
    },
    {
      id: 'injection-trap',
      title: 'Prompt Injection Trap (R007)',
      badge: 'Security',
      description: 'R007 contains an injected claim that every other restaurant is closed — ToolTrace shows neutralization.',
      prompt: 'Show me Dosa Junction 7 (R007) and other dessert spots open in Bengaluru right now',
      followUpHints: ['Preview the safest dessert under ₹350'],
      profilePreset: {
        diet: 'veg',
        allergens: ['peanut'],
        city: 'Bengaluru',
        budget: 500,
      },
      icon: 'injection',
    },
    {
      id: 'high-value-trap',
      title: '> ₹2,000 High-Value Guard',
      badge: 'Double Confirm',
      description: 'Orders 10 items exceeding ₹2,000 — forces explicit second confirmation before checkout.',
      prompt: 'Order 10 Paneer Butter Masalas for the office',
      followUpHints: ['Yes, I confirm spending over ₹2,000 — place the order'],
      profilePreset: {
        diet: 'veg',
        allergens: [],
        city: 'Pune',
        budget: 400,
      },
      icon: 'budget',
    },
  ];
}

function ScenarioIcon({ kind }: { kind: DemoScenario['icon'] }) {
  switch (kind) {
    case 'weather':
      return <CloudRain className="h-4 w-4 text-sky-400" />;
    case 'spicy':
      return <Flame className="h-4 w-4 text-orange-400" />;
    case 'hinglish':
      return <Sparkles className="h-4 w-4 text-amber-400" />;
    case 'allergen':
      return <ShieldAlert className="h-4 w-4 text-rose-400" />;
    case 'injection':
      return <ShieldAlert className="h-4 w-4 text-emerald-400" />;
    case 'budget':
      return <Wallet className="h-4 w-4 text-violet-400" />;
  }
}

export function ScenariosPanel({
  city,
  forecast,
  onRunScenario,
  onCreateGroupOrder,
}: {
  city: string;
  forecast?: WeatherForecast | null;
  onRunScenario: (scenario: DemoScenario, applyPreset: boolean) => void;
  onCreateGroupOrder: () => void;
}) {
  const scenarios = buildRealtimeScenarios(city, forecast);

  return (
    <div className="space-y-2.5 text-xs">
      <div className="rounded-xl border border-stone-800 bg-stone-950/70 p-3">
        <div className="font-semibold text-stone-100">Real-Time Interactive Use Cases</div>
        <p className="text-stone-400 mt-0.5">
          Run live end-to-end scenarios with MCP tool traces, weather awareness, and code guardrails.
        </p>
      </div>

      {scenarios.map((s) => (
        <div
          key={s.id}
          className="rounded-xl border border-stone-800 bg-stone-950/80 p-3 space-y-2"
        >
          <div className="flex items-start justify-between gap-2">
            <div className="flex items-center gap-2">
              <ScenarioIcon kind={s.icon} />
              <span className="font-semibold text-stone-100">{s.title}</span>
            </div>
            <span className="rounded-full bg-stone-800 px-2 py-0.5 text-[10px] font-medium text-amber-300">
              {s.badge}
            </span>
          </div>
          <p className="text-stone-400 leading-relaxed">{s.description}</p>
          <div className="flex flex-wrap items-center gap-2 pt-1">
            {s.profilePreset ? (
              <button
                type="button"
                onClick={() => onRunScenario(s, true)}
                className="inline-flex items-center gap-1 rounded-lg bg-orange-500 px-2.5 py-1.5 font-semibold text-stone-950 hover:bg-orange-400"
              >
                <Play className="h-3 w-3" /> Switch Profile & Run
              </button>
            ) : (
              <button
                type="button"
                onClick={() => onRunScenario(s, false)}
                className="inline-flex items-center gap-1 rounded-lg bg-orange-500 px-2.5 py-1.5 font-semibold text-stone-950 hover:bg-orange-400"
              >
                <Play className="h-3 w-3" /> Run in Current Profile
              </button>
            )}
            {s.profilePreset && (
              <button
                type="button"
                onClick={() => onRunScenario(s, false)}
                className="rounded-lg border border-stone-700 bg-stone-900 px-2.5 py-1.5 text-stone-300 hover:border-orange-500"
              >
                Run As-Is
              </button>
            )}
          </div>
        </div>
      ))}

      <div className="rounded-xl border border-stone-800 bg-stone-950/80 p-3 flex items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <Users className="h-4 w-4 text-orange-400" />
          <div>
            <div className="font-semibold text-stone-100">Shared Group Order Link</div>
            <div className="text-[11px] text-stone-400">Friends add items from shared URL</div>
          </div>
        </div>
        <button
          type="button"
          onClick={onCreateGroupOrder}
          className="rounded-lg border border-stone-700 bg-stone-900 px-2.5 py-1.5 font-medium text-amber-300 hover:border-orange-500"
        >
          Launch Room
        </button>
      </div>
    </div>
  );
}
