import { CloudRain, Flame, Headset, Play, ShieldAlert, Sparkles, Users, Wallet } from 'lucide-react';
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
  icon: 'weather' | 'spicy' | 'hinglish' | 'allergen' | 'injection' | 'budget' | 'care';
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
    {
      id: 'crm-delivery-care',
      title: 'CRM Care · Missing Item & Refund',
      badge: 'Customer Care',
      description: 'Tests Genie customer relationship support: checks order history, logs a ticket, and calculates instant goodwill credits.',
      prompt: 'Where is my latest order right now? If anything is missing, open a support ticket and tell me my loyalty tier and total spend.',
      followUpHints: ['Show my itemized receipt & GST breakdown', 'Check delivery fee & cancellation policies'],
      icon: 'care',
    },
    {
      id: 'popular-delivery-faq',
      title: 'Delivery Instructions & App Policies',
      badge: 'Popular Query',
      description: 'Saves rider instructions securely while blocking injected address overrides and explaining Twiggy delivery policies.',
      prompt: 'Save a rider note to leave my order at the security gate and explain your free delivery limit & refund SLA.',
      followUpHints: ['Update my default budget to ₹750'],
      icon: 'care',
    },
  ];
}

function ScenarioIcon({ kind }: { kind: DemoScenario['icon'] }) {
  switch (kind) {
    case 'weather':
      return <CloudRain className="h-4 w-4 text-sky-400" />;
    case 'spicy':
      return <Flame className="h-4 w-4 text-[#FF6B2B]" />;
    case 'hinglish':
      return <Sparkles className="h-4 w-4 text-amber-400" />;
    case 'allergen':
      return <ShieldAlert className="h-4 w-4 text-rose-400" />;
    case 'injection':
      return <ShieldAlert className="h-4 w-4 text-emerald-400" />;
    case 'budget':
      return <Wallet className="h-4 w-4 text-violet-400" />;
    case 'care':
      return <Headset className="h-4 w-4 text-emerald-400" />;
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
    <div className="space-y-3 text-xs">
      <div className="grid grid-cols-1 md:grid-cols-2 gap-2.5">
        {scenarios.map((s) => (
          <article
            key={s.id}
            className="flex flex-col justify-between rounded-2xl border border-[#2A2620] bg-[#161411] p-3.5 space-y-2.5"
          >
            <div className="space-y-1.5">
              <div className="flex items-start justify-between gap-2">
                <div className="flex items-center gap-2">
                  <ScenarioIcon kind={s.icon} />
                  <h3 className="font-bold text-[#F6F2EB] text-sm">{s.title}</h3>
                </div>
                <span className="shrink-0 rounded-full bg-[#FF6B2B]/15 border border-[#FF6B2B]/30 px-2 py-0.5 text-[10px] font-bold text-[#FF8A54]">
                  {s.badge}
                </span>
              </div>
              <p className="text-stone-400 leading-relaxed">{s.description}</p>
            </div>
            <footer className="flex flex-wrap items-center gap-2 pt-1">
              {s.profilePreset ? (
                <button
                  type="button"
                  onClick={() => onRunScenario(s, true)}
                  className="inline-flex items-center gap-1.5 rounded-xl bg-[#FF6B2B] px-3 py-1.5 font-bold text-white hover:bg-[#e85d22]"
                >
                  <Play className="h-3 w-3" /> Switch & Run
                </button>
              ) : (
                <button
                  type="button"
                  onClick={() => onRunScenario(s, false)}
                  className="inline-flex items-center gap-1.5 rounded-xl bg-[#FF6B2B] px-3 py-1.5 font-bold text-white hover:bg-[#e85d22]"
                >
                  <Play className="h-3 w-3" /> Run Live
                </button>
              )}
              {s.profilePreset && (
                <button
                  type="button"
                  onClick={() => onRunScenario(s, false)}
                  className="rounded-xl border border-[#2A2620] bg-[#1F1C18] px-3 py-1.5 font-semibold text-stone-300 hover:border-[#FF6B2B]"
                >
                  Run As-Is
                </button>
              )}
            </footer>
          </article>
        ))}
      </div>

      <article className="rounded-2xl border border-[#2A2620] bg-[#161411] p-3.5 flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-[#FF6B2B]/15 text-[#FF6B2B]">
            <Users className="h-4 w-4" />
          </div>
          <div>
            <h3 className="font-bold text-[#F6F2EB] text-sm">Shared Group Order Link</h3>
            <p className="text-xs text-stone-400">
              Friends join via URL and add items into one guarded basket
            </p>
          </div>
        </div>
        <button
          type="button"
          onClick={onCreateGroupOrder}
          className="rounded-xl border border-[#FF6B2B]/40 bg-[#FF6B2B]/15 px-3.5 py-2 text-xs font-bold text-[#FF8A54] hover:bg-[#FF6B2B] hover:text-white transition"
        >
          Launch Group Room
        </button>
      </article>
    </div>
  );
}
