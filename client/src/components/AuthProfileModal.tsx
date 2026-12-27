import { useEffect, useId, useRef, useState, type FormEvent } from 'react';
import { Crosshair, ShieldCheck, UserPlus, LogIn, Sparkles, X } from 'lucide-react';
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
  const dialogRef = useRef<HTMLDialogElement>(null);
  const titleId = useId();
  const baseId = useId();

  const [tab, setTab] = useState<'demo' | 'login' | 'signup'>(mode === 'profile' ? 'signup' : 'demo');
  const [email, setEmail] = useState(currentUser?.email ?? '');
  const [password, setPassword] = useState('');
  const [name, setName] = useState(currentUser?.name ?? 'Aarav');
  const [city, setCity] = useState(currentUser?.city ?? 'Bengaluru');
  const [address, setAddress] = useState(currentUser?.address ?? '');
  const [lat, setLat] = useState<number | undefined>(currentUser?.lat);
  const [lng, setLng] = useState<number | undefined>(currentUser?.lng);
  const [gpsStatus, setGpsStatus] = useState('');
  const [diet, setDiet] = useState<DietType>(currentUser?.diet ?? 'veg');
  const [allergens, setAllergens] = useState<string[]>(currentUser?.allergens ?? ['peanut']);
  const [budget, setBudget] = useState(currentUser?.budget ?? 500);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;
    if (!dialog.open) {
      dialog.showModal();
    }
    const handleCancel = (e: Event) => {
      if (!onClose) {
        e.preventDefault();
      } else {
        onClose();
      }
    };
    dialog.addEventListener('cancel', handleCancel);
    return () => dialog.removeEventListener('cancel', handleCancel);
  }, [onClose]);

  const toggleAllergen = (a: string) => {
    setAllergens((prev) => (prev.includes(a) ? prev.filter((x) => x !== a) : [...prev, a]));
  };

  function handleCityChange(nextCity: string) {
    setCity(nextCity);
    if (nextCity !== currentUser?.city) {
      // Clear stale cross-city street/coords so backend sets the new city hub cleanly
      setAddress('');
      setLat(undefined);
      setLng(undefined);
      setGpsStatus(`Switched city to ${nextCity} (hub center will be used unless address is set).`);
    }
  }

  function handleDetectGps() {
    if (!('geolocation' in navigator)) {
      setGpsStatus('Geolocation is not supported in this browser.');
      return;
    }
    setGpsStatus('Requesting GPS...');
    navigator.geolocation.getCurrentPosition(
      async (pos) => {
        try {
          const rev = await api.reverseGeocode(pos.coords.latitude, pos.coords.longitude);
          setCity(rev.nearest_service_city);
          setAddress(rev.address);
          setLat(rev.lat);
          setLng(rev.lng);
          setGpsStatus(
            rev.in_service_zone
              ? `Pinned: ${rev.short_label} (${rev.nearest_service_city})`
              : `GPS outside hub (${rev.distance_to_hub_km} km from ${rev.nearest_service_city})`,
          );
        } catch {
          setGpsStatus('Could not reverse-geocode coordinates.');
        }
      },
      (err) => setGpsStatus(`GPS unavailable (${err.message}).`),
      { enableHighAccuracy: true, timeout: 8000 },
    );
  }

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
          lat,
          lng,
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
          lat,
          lng,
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
          lat,
          lng,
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
    <dialog
      ref={dialogRef}
      aria-labelledby={titleId}
      className="m-auto w-full max-w-lg rounded-3xl border border-[#2A2620] bg-[#161411] p-6 text-[#F6F2EB] shadow-2xl"
    >
      <div className="flex items-start justify-between gap-3 mb-4">
        <div className="flex items-center gap-3">
          <div className="flex h-10 w-10 items-center justify-center rounded-2xl bg-[#FF6B2B]/15 text-[#FF6B2B] border border-[#FF6B2B]/30">
            <ShieldCheck className="h-5 w-5" />
          </div>
          <div>
            <h1 id={titleId} className="text-lg font-bold text-[#F6F2EB]">
              {mode === 'profile' ? 'Telemetry & Dietary Firewall' : 'Launch Twiggy Genie Cockpit'}
            </h1>
            <p className="text-xs text-stone-400">
              MCP guardrails enforce your diet, allergens & budget in code
            </p>
          </div>
        </div>
        {onClose && (
          <button
            type="button"
            onClick={onClose}
            aria-label="Close modal"
            className="rounded-full p-2 text-stone-400 hover:bg-[#23201B] hover:text-white"
          >
            <X className="h-4 w-4" />
          </button>
        )}
      </div>

      {mode === 'auth' && (
        <div className="grid grid-cols-3 gap-1 rounded-2xl bg-[#0E0D0B] border border-[#2A2620] p-1 mb-4 text-xs font-semibold">
          <button
            type="button"
            onClick={() => setTab('demo')}
            className={`flex items-center justify-center gap-1.5 rounded-xl py-2 transition ${
              tab === 'demo' ? 'bg-[#FF6B2B] text-white shadow-sm' : 'text-stone-400 hover:text-stone-200'
            }`}
          >
            <Sparkles className="h-3.5 w-3.5" />
            Instant Demo
          </button>
          <button
            type="button"
            onClick={() => setTab('login')}
            className={`flex items-center justify-center gap-1.5 rounded-xl py-2 transition ${
              tab === 'login' ? 'bg-[#FF6B2B] text-white shadow-sm' : 'text-stone-400 hover:text-stone-200'
            }`}
          >
            <LogIn className="h-3.5 w-3.5" />
            Log In
          </button>
          <button
            type="button"
            onClick={() => setTab('signup')}
            className={`flex items-center justify-center gap-1.5 rounded-xl py-2 transition ${
              tab === 'signup' ? 'bg-[#FF6B2B] text-white shadow-sm' : 'text-stone-400 hover:text-stone-200'
            }`}
          >
            <UserPlus className="h-3.5 w-3.5" />
            Sign Up
          </button>
        </div>
      )}

      <form onSubmit={handleSubmit} className="space-y-3.5 text-sm">
        {mode === 'auth' && (tab === 'login' || tab === 'signup') && (
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label htmlFor={`${baseId}-email`} className="block text-xs font-medium text-stone-400 mb-1">
                Email
              </label>
              <input
                id={`${baseId}-email`}
                type="email"
                required
                autoComplete="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="you@example.com"
                className="w-full rounded-xl border border-[#2A2620] bg-[#0E0D0B] px-3 py-2 text-[#F6F2EB]"
              />
            </div>
            <div>
              <label htmlFor={`${baseId}-pwd`} className="block text-xs font-medium text-stone-400 mb-1">
                Password
              </label>
              <input
                id={`${baseId}-pwd`}
                type="password"
                required
                minLength={4}
                autoComplete={tab === 'login' ? 'current-password' : 'new-password'}
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="••••••"
                className="w-full rounded-xl border border-[#2A2620] bg-[#0E0D0B] px-3 py-2 text-[#F6F2EB]"
              />
            </div>
          </div>
        )}

        {(mode === 'profile' || tab !== 'login') && (
          <>
            <div className="grid grid-cols-3 gap-3">
              <div>
                <label htmlFor={`${baseId}-name`} className="block text-xs font-medium text-stone-400 mb-1">
                  Name
                </label>
                <input
                  id={`${baseId}-name`}
                  type="text"
                  autoComplete="name"
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  className="w-full rounded-xl border border-[#2A2620] bg-[#0E0D0B] px-3 py-2 text-[#F6F2EB]"
                />
              </div>
              <div>
                <label htmlFor={`${baseId}-city`} className="block text-xs font-medium text-stone-400 mb-1">
                  City
                </label>
                <select
                  id={`${baseId}-city`}
                  value={city}
                  onChange={(e) => handleCityChange(e.target.value)}
                  className="w-full rounded-xl border border-[#2A2620] bg-[#0E0D0B] px-3 py-2 text-[#F6F2EB]"
                >
                  {CITIES.map((c) => (
                    <option key={c} value={c}>
                      {c}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label htmlFor={`${baseId}-budget`} className="block text-xs font-medium text-stone-400 mb-1">
                  Budget (₹)
                </label>
                <input
                  id={`${baseId}-budget`}
                  type="number"
                  min={50}
                  max={50000}
                  value={budget}
                  onChange={(e) => setBudget(Number(e.target.value))}
                  className="w-full rounded-xl border border-[#2A2620] bg-[#0E0D0B] px-3 py-2 text-[#F6F2EB]"
                />
              </div>
            </div>

            <div>
              <div className="flex items-center justify-between gap-2 mb-1">
                <label htmlFor={`${baseId}-addr`} className="block text-xs font-medium text-stone-400">
                  Delivery Address (optional — defaults to city center)
                </label>
                <button
                  type="button"
                  onClick={handleDetectGps}
                  className="inline-flex items-center gap-1 rounded-lg border border-sky-500/40 bg-sky-500/15 px-2 py-0.5 text-[10px] font-bold text-sky-300 hover:bg-sky-500 hover:text-stone-950"
                >
                  <Crosshair className="h-3 w-3" /> Use GPS
                </button>
              </div>
              <input
                id={`${baseId}-addr`}
                type="text"
                autoComplete="street-address"
                value={address}
                onChange={(e) => {
                  setAddress(e.target.value);
                  setLat(undefined);
                  setLng(undefined);
                }}
                placeholder={`e.g. Indiranagar 100ft Rd, ${city}`}
                className="w-full rounded-xl border border-[#2A2620] bg-[#0E0D0B] px-3 py-2 text-[#F6F2EB]"
              />
              {gpsStatus && (
                <p className="mt-1 text-[11px] font-mono text-sky-300">{gpsStatus}</p>
              )}
            </div>

            <div>
              <span className="block text-xs font-medium text-stone-400 mb-1.5">Dietary Preference</span>
              <div className="grid grid-cols-4 gap-2">
                {DIETS.map((d) => (
                  <button
                    key={d.value}
                    type="button"
                    onClick={() => setDiet(d.value)}
                    aria-pressed={diet === d.value}
                    className={`rounded-xl border px-2 py-2 text-xs font-semibold transition ${
                      diet === d.value
                        ? 'border-emerald-500 bg-emerald-500/15 text-emerald-300'
                        : 'border-[#2A2620] bg-[#0E0D0B] text-stone-400 hover:border-stone-600'
                    }`}
                  >
                    {d.label}
                  </button>
                ))}
              </div>
            </div>

            <div>
              <span className="block text-xs font-medium text-stone-400 mb-1.5">
                Allergens to Block (code-level firewall)
              </span>
              <div className="flex flex-wrap gap-1.5">
                {ALLERGENS.map((a) => {
                  const active = allergens.includes(a);
                  return (
                    <button
                      key={a}
                      type="button"
                      onClick={() => toggleAllergen(a)}
                      aria-pressed={active}
                      className={`rounded-full border px-3 py-1 text-xs font-medium transition ${
                        active
                          ? 'border-rose-500 bg-rose-500/15 text-rose-300'
                          : 'border-[#2A2620] bg-[#0E0D0B] text-stone-400 hover:border-stone-600'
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
          <div role="alert" className="rounded-xl border border-rose-500/40 bg-rose-950/40 px-3 py-2 text-xs text-rose-300">
            {error}
          </div>
        )}

        <button
          type="submit"
          disabled={loading}
          autoFocus
          className="w-full rounded-xl bg-[#FF6B2B] py-2.5 font-bold text-white shadow-sm hover:bg-[#e85d22] disabled:opacity-50"
        >
          {loading
            ? 'Connecting...'
            : mode === 'profile'
              ? 'Save Firewall Profile'
              : tab === 'demo'
                ? 'Launch Live Cockpit'
                : tab === 'login'
                  ? 'Log In'
                  : 'Create Account'}
        </button>
      </form>
    </dialog>
  );
}
