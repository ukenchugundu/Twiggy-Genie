import { useState, type FormEvent } from 'react';
import { ShieldCheck, UserPlus, LogIn, Sparkles, X } from 'lucide-react';
import { api } from '../api';
import type { DietType, PublicUser } from '../types';

const CITIES = ['Bengaluru', 'Mumbai', 'Delhi', 'Hyderabad', 'Pune', 'Chennai'];
const ALLERGENS = ['peanut', 'tree_nut', 'dairy', 'gluten', 'soy', 'egg', 'shellfish'];
const DIETS: Array<{ value: DietType; label: string }> = [
  { value: 'veg', label: 'Vegetarian' },
  { value: 'jain', label: 'Jain' },
  { value: 'eggetarian', label: 'Eggetarian' },
  { value: 'nonveg', label: 'Non-Veg' },
];

export function AuthProfileModal({
  mode,
  currentUser,
  token,
  onClose,
  onAuthenticated,
}: {
  mode: 'auth' | 'profile';
  currentUser: PublicUser | null;
  token: string | null;
  onClose?: () => void;
  onAuthenticated: (token: string, user: PublicUser) => void;
}) {
  const [tab, setTab] = useState<'demo' | 'login' | 'signup'>(mode === 'profile' ? 'signup' : 'demo');
  const [email, setEmail] = useState(currentUser?.email ?? '');
  const [password, setPassword] = useState('');
  const [name, setName] = useState(currentUser?.name ?? 'Aarav');
  const [city, setCity] = useState(currentUser?.city ?? 'Bengaluru');
  const [address, setAddress] = useState(currentUser?.address ?? '');
  const [diet, setDiet] = useState<DietType>(currentUser?.diet ?? 'veg');
  const [allergens, setAllergens] = useState<string[]>(currentUser?.allergens ?? ['peanut']);
  const [budget, setBudget] = useState(currentUser?.budget ?? 500);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');

  const toggleAllergen = (a: string) => {
    setAllergens((prev) => (prev.includes(a) ? prev.filter((x) => x !== a) : [...prev, a]));
  };

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    setError('');
    setLoading(true);
    try {
      if (mode === 'profile' && token) {
        const res = await api.updateProfile(token, {
          name,
          city,
          address: address || undefined,
          diet,
          allergens,
          budget: Number(budget) || 500,
        });
        onAuthenticated(token, res.user);
        onClose?.();
        return;
      }

      if (tab === 'demo') {
        const res = await api.createDemoToken({
          name,
          city,
          address: address || undefined,
          diet,
          allergens,
          budget: Number(budget) || 500,
        });
        onAuthenticated(res.token, res.user);
        onClose?.();
      } else if (tab === 'login') {
        const res = await api.login(email, password);
        onAuthenticated(res.token, res.user);
        onClose?.();
      } else {
        const res = await api.signup({
          email,
          password,
          name,
          city,
          address: address || undefined,
          diet,
          allergens,
          budget: Number(budget) || 500,
        });
        onAuthenticated(res.token, res.user);
        onClose?.();
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Something went wrong');
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4 backdrop-blur-sm">
      <div className="w-full max-w-lg rounded-2xl border border-stone-800 bg-stone-900 p-6 shadow-2xl">
        <div className="flex items-center justify-between mb-4">
          <div className="flex items-center gap-2.5">
            <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-orange-500/20 text-orange-400">
              <ShieldCheck className="h-5 w-5" />
            </div>
            <div>
              <h2 className="text-lg font-bold text-stone-100">
                {mode === 'profile' ? 'Dietary Firewall & Profile' : 'Sign in to Twiggy Genie'}
              </h2>
              <p className="text-xs text-stone-400">
                Guardrails enforce your diet & allergens in code on every MCP tool call
              </p>
            </div>
          </div>
          {onClose && (
            <button
              type="button"
              onClick={onClose}
              className="rounded-lg p-1.5 text-stone-400 hover:bg-stone-800 hover:text-stone-200"
            >
              <X className="h-4 w-4" />
            </button>
          )}
        </div>

        {mode === 'auth' && (
          <div className="grid grid-cols-3 gap-1 rounded-xl bg-stone-950 p-1 mb-4 text-xs font-medium">
            <button
              type="button"
              onClick={() => setTab('demo')}
              className={`flex items-center justify-center gap-1.5 rounded-lg py-2 ${
                tab === 'demo' ? 'bg-orange-500 text-stone-950 font-semibold' : 'text-stone-400'
              }`}
            >
              <Sparkles className="h-3.5 w-3.5" />
              Instant Demo
            </button>
            <button
              type="button"
              onClick={() => setTab('login')}
              className={`flex items-center justify-center gap-1.5 rounded-lg py-2 ${
                tab === 'login' ? 'bg-orange-500 text-stone-950 font-semibold' : 'text-stone-400'
              }`}
            >
              <LogIn className="h-3.5 w-3.5" />
              Log In
            </button>
            <button
              type="button"
              onClick={() => setTab('signup')}
              className={`flex items-center justify-center gap-1.5 rounded-lg py-2 ${
                tab === 'signup' ? 'bg-orange-500 text-stone-950 font-semibold' : 'text-stone-400'
              }`}
            >
              <UserPlus className="h-3.5 w-3.5" />
              Sign Up
            </button>
          </div>
        )}

        <form onSubmit={handleSubmit} className="space-y-3.5 text-sm">
          {(mode === 'auth' && (tab === 'login' || tab === 'signup')) && (
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-xs text-stone-400 mb-1">Email</label>
                <input
                  type="email"
                  required
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="you@example.com"
                  className="w-full rounded-lg border border-stone-700 bg-stone-950 px-3 py-2 text-stone-100 outline-none focus:border-orange-500"
                />
              </div>
              <div>
                <label className="block text-xs text-stone-400 mb-1">Password</label>
                <input
                  type="password"
                  required
                  minLength={4}
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="••••••"
                  className="w-full rounded-lg border border-stone-700 bg-stone-950 px-3 py-2 text-stone-100 outline-none focus:border-orange-500"
                />
              </div>
            </div>
          )}

          {(mode === 'profile' || tab !== 'login') && (
            <>
              <div className="grid grid-cols-3 gap-3">
                <div>
                  <label className="block text-xs text-stone-400 mb-1">Name</label>
                  <input
                    type="text"
                    value={name}
                    onChange={(e) => setName(e.target.value)}
                    className="w-full rounded-lg border border-stone-700 bg-stone-950 px-3 py-2 text-stone-100 outline-none focus:border-orange-500"
                  />
                </div>
                <div>
                  <label className="block text-xs text-stone-400 mb-1">City</label>
                  <select
                    value={city}
                    onChange={(e) => setCity(e.target.value)}
                    className="w-full rounded-lg border border-stone-700 bg-stone-950 px-3 py-2 text-stone-100 outline-none focus:border-orange-500"
                  >
                    {CITIES.map((c) => (
                      <option key={c} value={c}>
                        {c}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-xs text-stone-400 mb-1">Budget (₹)</label>
                  <input
                    type="number"
                    min={50}
                    max={50000}
                    value={budget}
                    onChange={(e) => setBudget(Number(e.target.value))}
                    className="w-full rounded-lg border border-stone-700 bg-stone-950 px-3 py-2 text-stone-100 outline-none focus:border-orange-500"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs text-stone-400 mb-1">
                  Delivery Address (optional — defaults to city center)
                </label>
                <input
                  type="text"
                  value={address}
                  onChange={(e) => setAddress(e.target.value)}
                  placeholder={`e.g. Indiranagar 100ft Rd, ${city}`}
                  className="w-full rounded-lg border border-stone-700 bg-stone-950 px-3 py-2 text-stone-100 outline-none focus:border-orange-500"
                />
              </div>

              <div>
                <label className="block text-xs text-stone-400 mb-1.5">Dietary Preference</label>
                <div className="grid grid-cols-4 gap-2">
                  {DIETS.map((d) => (
                    <button
                      key={d.value}
                      type="button"
                      onClick={() => setDiet(d.value)}
                      className={`rounded-lg border px-2 py-2 text-xs font-medium transition ${
                        diet === d.value
                          ? 'border-emerald-500 bg-emerald-500/20 text-emerald-300'
                          : 'border-stone-700 bg-stone-950 text-stone-300 hover:border-stone-600'
                      }`}
                    >
                      {d.label}
                    </button>
                  ))}
                </div>
              </div>

              <div>
                <label className="block text-xs text-stone-400 mb-1.5">
                  Allergens to Block (strict code-level firewall)
                </label>
                <div className="flex flex-wrap gap-1.5">
                  {ALLERGENS.map((a) => {
                    const active = allergens.includes(a);
                    return (
                      <button
                        key={a}
                        type="button"
                        onClick={() => toggleAllergen(a)}
                        className={`rounded-full border px-3 py-1 text-xs font-medium transition ${
                          active
                            ? 'border-rose-500 bg-rose-500/20 text-rose-300'
                            : 'border-stone-700 bg-stone-950 text-stone-400 hover:border-stone-600'
                        }`}
                      >
                        {active ? `✕ ${a}` : a}
                      </button>
                    );
                  })}
                </div>
              </div>
            </>
          )}

          {error && (
            <div className="rounded-lg border border-rose-500/40 bg-rose-950/40 px-3 py-2 text-xs text-rose-300">
              {error}
            </div>
          )}

          <button
            type="submit"
            disabled={loading}
            className="w-full rounded-xl bg-orange-500 py-2.5 font-semibold text-stone-950 hover:bg-orange-400 disabled:opacity-50"
          >
            {loading
              ? 'Working...'
              : mode === 'profile'
                ? 'Save Profile'
                : tab === 'demo'
                  ? 'Start Demo Session'
                  : tab === 'login'
                    ? 'Log In'
                    : 'Create Account'}
          </button>
        </form>
      </div>
    </div>
  );
}
