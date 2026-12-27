import type { VegType } from '../types';

export function VegBadge({ vegType, jain }: { vegType: VegType; jain?: boolean }) {
  const color =
    vegType === 'veg'
      ? { border: 'border-emerald-600', fill: 'bg-emerald-600', label: 'Vegetarian' }
      : vegType === 'egg'
        ? { border: 'border-amber-500', fill: 'bg-amber-500', label: 'Contains Egg' }
        : { border: 'border-rose-700', fill: 'bg-rose-700', label: 'Non-Vegetarian' };

  return (
    <span className="inline-flex items-center gap-1.5">
      <span
        title={color.label}
        aria-label={color.label}
        className={`inline-flex h-4 w-4 items-center justify-center rounded-[4px] border-[1.5px] bg-white ${color.border}`}
      >
        {vegType === 'nonveg' ? (
          <span
            className="block h-0 w-0 border-x-[4px] border-x-transparent border-b-[7px] border-b-rose-700"
            aria-hidden="true"
          />
        ) : (
          <span className={`block h-2 w-2 rounded-full ${color.fill}`} aria-hidden="true" />
        )}
      </span>
      {jain && (
        <span className="rounded-full bg-emerald-50 px-1.5 py-0.5 text-[10px] font-bold uppercase tracking-wide text-emerald-700 border border-emerald-200">
          Jain
        </span>
      )}
    </span>
  );
}

const CUISINE_STYLES: Record<string, { gradient: string; emoji: string; accent: string }> = {
  'South Indian': {
    gradient: 'from-amber-100 via-orange-50 to-yellow-100',
    emoji: '🥞',
    accent: 'text-amber-900',
  },
  'North Indian': {
    gradient: 'from-orange-100 via-amber-50 to-rose-100',
    emoji: '🍛',
    accent: 'text-orange-950',
  },
  Biryani: {
    gradient: 'from-yellow-100 via-orange-100 to-amber-200',
    emoji: '🍚',
    accent: 'text-amber-950',
  },
  Chinese: {
    gradient: 'from-rose-100 via-orange-50 to-amber-100',
    emoji: '🥢',
    accent: 'text-rose-950',
  },
  'Street Food': {
    gradient: 'from-orange-200 via-amber-100 to-yellow-50',
    emoji: '🥙',
    accent: 'text-orange-950',
  },
  Healthy: {
    gradient: 'from-emerald-100 via-lime-50 to-teal-100',
    emoji: '🥗',
    accent: 'text-emerald-950',
  },
  Desserts: {
    gradient: 'from-pink-100 via-rose-50 to-amber-100',
    emoji: '🍨',
    accent: 'text-pink-950',
  },
  Seafood: {
    gradient: 'from-sky-100 via-cyan-50 to-blue-100',
    emoji: '🍤',
    accent: 'text-sky-950',
  },
};

export function getCuisineVisual(cuisine: string) {
  return (
    CUISINE_STYLES[cuisine] ?? {
      gradient: 'from-stone-100 via-orange-50 to-amber-100',
      emoji: '🍽️',
      accent: 'text-stone-900',
    }
  );
}
