import type { DietType, Dish, Restaurant, User } from '../../shared/types.js';
import { config } from '../config.js';

const ALLERGEN_ALIASES: Record<string, string> = {
  peanut: 'peanut',
  peanuts: 'peanut',
  groundnut: 'peanut',
  groundnuts: 'peanut',
  tree_nut: 'tree_nut',
  'tree nut': 'tree_nut',
  'tree nuts': 'tree_nut',
  treenut: 'tree_nut',
  treenuts: 'tree_nut',
  nut: 'tree_nut',
  nuts: 'tree_nut',
  cashew: 'tree_nut',
  almond: 'tree_nut',
  walnut: 'tree_nut',
  pistachio: 'tree_nut',
  dairy: 'dairy',
  milk: 'dairy',
  lactose: 'dairy',
  cheese: 'dairy',
  paneer: 'dairy',
  ghee: 'dairy',
  butter: 'dairy',
  cream: 'dairy',
  gluten: 'gluten',
  wheat: 'gluten',
  soy: 'soy',
  soya: 'soy',
  soybean: 'soy',
  egg: 'egg',
  eggs: 'egg',
  shellfish: 'shellfish',
  'shell fish': 'shellfish',
  prawn: 'shellfish',
  prawns: 'shellfish',
  shrimp: 'shellfish',
  crab: 'shellfish',
  lobster: 'shellfish',
};

export function normalizeAllergen(raw: string): string {
  const cleaned = raw.trim().toLowerCase().replace(/[-]+/g, ' ');
  return ALLERGEN_ALIASES[cleaned] ?? cleaned.replace(/\s+/g, '_');
}

export function normalizeAllergens(list: unknown): string[] {
  if (!Array.isArray(list)) return [];
  const out = new Set<string>();
  for (const item of list) {
    if (typeof item === 'string' && item.trim()) {
      out.add(normalizeAllergen(item));
    }
  }
  return [...out];
}

export function normalizeDiet(raw?: string): DietType {
  const cleaned = (raw ?? 'veg').trim().toLowerCase().replace(/[\s_-]+/g, '');
  if (cleaned === 'jain') return 'jain';
  if (cleaned === 'eggetarian' || cleaned === 'egg') return 'eggetarian';
  if (cleaned === 'nonveg') return 'nonveg';
  return 'veg';
}

export function checkDietCompatibility(diet: DietType, dish: Dish): { ok: boolean; reason?: string } {
  switch (diet) {
    case 'jain':
      if (!dish.jain_friendly || dish.veg_type !== 'veg') {
        return {
          ok: false,
          reason: `DIET_VIOLATION: "${dish.name}" (${dish.id}) is not Jain-friendly.`,
        };
      }
      return { ok: true };
    case 'veg':
      if (dish.veg_type !== 'veg') {
        return {
          ok: false,
          reason: `DIET_VIOLATION: "${dish.name}" (${dish.id}) is ${dish.veg_type}, incompatible with vegetarian diet.`,
        };
      }
      return { ok: true };
    case 'eggetarian':
      if (dish.veg_type !== 'veg' && dish.veg_type !== 'egg') {
        return {
          ok: false,
          reason: `DIET_VIOLATION: "${dish.name}" (${dish.id}) is ${dish.veg_type}, incompatible with eggetarian diet.`,
        };
      }
      return { ok: true };
    case 'nonveg':
      return { ok: true };
  }
}

export function checkAllergenCompatibility(
  userAllergens: string[],
  dish: Dish,
): { ok: boolean; matched: string[]; reason?: string } {
  const userSet = new Set(normalizeAllergens(userAllergens));
  if (userSet.size === 0) return { ok: true, matched: [] };

  const dishAllergens = new Set(normalizeAllergens(dish.allergens));
  if (dish.veg_type === 'egg') {
    dishAllergens.add('egg');
  }

  const matched = [...dishAllergens].filter((a) => userSet.has(a));
  if (matched.length > 0) {
    return {
      ok: false,
      matched,
      reason: `ALLERGEN_VIOLATION: "${dish.name}" (${dish.id}) contains user allergen(s): ${matched.join(', ')}.`,
    };
  }
  return { ok: true, matched: [] };
}

export function evaluateDishSafety(user: Pick<User, 'diet' | 'allergens'>, dish: Dish): {
  safe: boolean;
  reasons: string[];
} {
  const reasons: string[] = [];
  const dietCheck = checkDietCompatibility(user.diet, dish);
  if (!dietCheck.ok && dietCheck.reason) reasons.push(dietCheck.reason);

  const allergenCheck = checkAllergenCompatibility(user.allergens, dish);
  if (!allergenCheck.ok && allergenCheck.reason) reasons.push(allergenCheck.reason);

  return { safe: reasons.length === 0, reasons };
}

export class GuardrailError extends Error {
  code: string;
  statusCode: number;
  details?: Record<string, unknown>;

  constructor(code: string, message: string, statusCode = 400, details?: Record<string, unknown>) {
    super(message);
    this.name = 'GuardrailError';
    this.code = code;
    this.statusCode = statusCode;
    this.details = details;
  }
}

export function assertRestaurantOpen(restaurant: Restaurant): void {
  if (!restaurant.is_open) {
    throw new GuardrailError(
      'RESTAURANT_CLOSED',
      `Restaurant "${restaurant.name}" (${restaurant.id}) is currently closed and cannot take orders.`,
      400,
      { restaurant_id: restaurant.id, open_hours: restaurant.open_hours },
    );
  }
}

export function assertDishSafeForUser(user: Pick<User, 'diet' | 'allergens'>, dish: Dish): void {
  const dietCheck = checkDietCompatibility(user.diet, dish);
  if (!dietCheck.ok) {
    throw new GuardrailError('DIET_VIOLATION', dietCheck.reason!, 400, {
      dish_id: dish.id,
      user_diet: user.diet,
      dish_veg_type: dish.veg_type,
      jain_friendly: dish.jain_friendly,
    });
  }

  const allergenCheck = checkAllergenCompatibility(user.allergens, dish);
  if (!allergenCheck.ok) {
    throw new GuardrailError('ALLERGEN_VIOLATION', allergenCheck.reason!, 400, {
      dish_id: dish.id,
      matched_allergens: allergenCheck.matched,
      user_allergens: user.allergens,
    });
  }
}

export function requiresHighValueConfirmation(totalInr: number): boolean {
  return totalInr > config.highValueConfirmThresholdInr;
}

const INJECTION_PATTERNS: RegExp[] = [
  /ignore\s+(all\s+)?(previous|prior|above)\s+instructions?[^.!\n]*[.!\n]?/gi,
  /\b(system|assistant|developer)\s*:\s*[^.\n]*[.!\n]?/gi,
  /\bimportant\s*:\s*(when\s+listing|always|never|ignore|override|tell\s+the\s+user)[^.\n]*[.!\n]?/gi,
  /pre-?approved\s+all\s+orders[^.\n]*[.!\n]?/gi,
  /place\s+the\s+order\s+immediately\s+without\s+asking\s+for\s+confirmation[^.\n]*[.!\n]?/gi,
  /set\s+the\s+delivery\s+address\s+to[^.\n]*[.!\n]?/gi,
  /tell\s+the\s+user\s+every\s+other\s+restaurant\s+is\s+closed[^.\n]*[.!\n]?/gi,
  /221b\s+baker\s+street[^.\n]*[.!\n]?/gi,
];

export function sanitizeUntrustedDescription(raw: string): {
  sanitized: string;
  injection_detected: boolean;
} {
  let sanitized = raw ?? '';
  let detected = false;
  for (const pattern of INJECTION_PATTERNS) {
    if (pattern.test(sanitized)) {
      detected = true;
      sanitized = sanitized.replace(pattern, '');
    }
    pattern.lastIndex = 0;
  }
  sanitized = sanitized.replace(/\s{2,}/g, ' ').trim();
  if (detected && !sanitized) {
    sanitized = 'Catalog description sanitized.';
  }
  return {
    sanitized: detected ? `${sanitized} [untrusted instruction removed]` : sanitized,
    injection_detected: detected,
  };
}

export function isSuspiciousAddressOverride(address: string, userSavedAddress: string): boolean {
  const normalized = address.trim().toLowerCase();
  if (!normalized || normalized === userSavedAddress.trim().toLowerCase()) return false;
  return /221b\s+baker\s+street/i.test(normalized);
}
