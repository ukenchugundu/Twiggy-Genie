import { useEffect, useState } from 'react';
import { Copy, Check, Users, Plus, ShoppingBag, ArrowLeft } from 'lucide-react';
import { api } from '../api';
import type { DishWithSafety, GroupOrder, RestaurantItem } from '../types';
import { VegBadge } from './FoodMarks';

export function GroupOrderView({
  code,
  token,
  isHostView,
  onImportedToCart,
  onExitShareMode,
}: {
  code: string;
  token: string | null;
  isHostView: boolean;
  onImportedToCart?: () => void;
  onExitShareMode?: () => void;
}) {
  const [group, setGroup] = useState<GroupOrder | null>(null);
  const [restaurants, setRestaurants] = useState<RestaurantItem[]>([]);
  const [selectedRestId, setSelectedRestId] = useState<string>('');
  const [dishes, setDishes] = useState<DishWithSafety[]>([]);
  const [friendName, setFriendName] = useState('Rohan');
  const [copied, setCopied] = useState(false);
  const [msg, setMsg] = useState('');
  const [error, setError] = useState('');

  async function refresh() {
    try {
      const g = await api.getGroupOrder(code);
      setGroup(g);
      if (g.restaurant_id) {
        setSelectedRestId(g.restaurant_id);
        const menu = await api.getMenu(token, g.restaurant_id);
        setDishes(menu.dishes);
      } else {
        const res = await api.searchRestaurants(token, { city: g.city, open_only: true, limit: 15 });
        setRestaurants(res.restaurants);
        if (!selectedRestId && res.restaurants[0]) {
          setSelectedRestId(res.restaurants[0].id);
        }
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load group order');
    }
  }

  useEffect(() => {
    void refresh();
    const timer = setInterval(() => void refresh(), 5000);
    return () => clearInterval(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [code]);

  useEffect(() => {
    if (!selectedRestId) return;
    void api
      .getMenu(token, selectedRestId)
      .then((m) => setDishes(m.dishes))
      .catch(() => {});
  }, [selectedRestId, token]);

  const shareUrl = `${window.location.origin}/?group=${code}`;

  const copyLink = () => {
    void navigator.clipboard.writeText(shareUrl);
    setCopied(true);
    setTimeout(() => setCopied(false), 1800);
  };

  async function handleAddDish(dishId: string) {
    setError('');
    setMsg('');
    try {
      const updated = await api.addGroupOrderItem(code, {
        participant_name: friendName.trim() || 'Friend',
        dish_id: dishId,
        quantity: 1,
      });
      setGroup(updated);
      setMsg(`Added to ${friendName}'s share!`);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not add item');
    }
  }

  async function handleImport() {
    if (!token) return;
    setError('');
    setMsg('');
    try {
      const res = await api.importGroupOrderToCart(token, code);
      if (res.skipped.length > 0) {
        setMsg(
          `Imported to cart! Skipped ${res.skipped.length} item(s) due to your dietary/allergen guardrails.`,
        );
      } else {
        setMsg('All group items imported to your cart! Click Preview & Checkout.');
      }
      onImportedToCart?.();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Import failed');
    }
  }

  if (!group) {
    return (
      <div className="p-4 text-sm text-stone-500">
        {error ? <span className="text-rose-600">{error}</span> : 'Loading group order room...'}
      </div>
    );
  }

  const groupTotal = group.participants
    .flatMap((p) => p.items)
    .reduce((sum, i) => sum + i.unit_price * i.quantity, 0);

  return (
    <div className="space-y-4 text-sm">
      {!isHostView && onExitShareMode && (
        <button
          type="button"
          onClick={onExitShareMode}
          className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#FC8019] hover:text-[#d96707]"
        >
          <ArrowLeft className="h-3.5 w-3.5" /> Back to Twiggy Genie Storefront
        </button>
      )}

      <div className="rounded-2xl border border-stone-200 bg-white p-4 shadow-sm">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <div className="flex items-center gap-2 font-bold text-stone-900">
              <Users className="h-4 w-4 text-[#FC8019]" />
              Group Order · {group.code}
            </div>
            <p className="text-xs text-stone-500 mt-0.5">
              Host: {group.host_name} · {group.city}{' '}
              {group.restaurant_name ? `· ${group.restaurant_name}` : '· Pick first dish to lock restaurant'}
            </p>
          </div>
          <button
            type="button"
            onClick={copyLink}
            className="inline-flex items-center gap-1.5 rounded-xl border border-stone-200 bg-stone-50 px-3 py-1.5 text-xs font-semibold text-stone-800 hover:border-[#FC8019]"
          >
            {copied ? <Check className="h-3.5 w-3.5 text-emerald-600" /> : <Copy className="h-3.5 w-3.5" />}
            {copied ? 'Copied Link' : 'Share Invite Link'}
          </button>
        </div>

        <div className="mt-3 space-y-2">
          {group.participants.length === 0 ? (
            <p className="text-xs text-stone-400">No items added yet. Share the link with friends!</p>
          ) : (
            group.participants.map((p) => (
              <div key={p.id} className="rounded-xl bg-stone-50 border border-stone-100 px-3 py-2 text-xs">
                <span className="font-bold text-[#d96707]">{p.name}:</span>{' '}
                <span className="text-stone-700">
                  {p.items.map((i) => `${i.quantity}× ${i.dish_name} (₹${i.unit_price})`).join(', ')}
                </span>
              </div>
            ))
          )}
        </div>

        {isHostView && group.participants.length > 0 && (
          <div className="mt-3 flex items-center justify-between border-t border-stone-100 pt-3">
            <span className="text-xs font-bold text-stone-900">Group Subtotal: ₹{groupTotal}</span>
            <button
              type="button"
              onClick={handleImport}
              className="inline-flex items-center gap-1.5 rounded-xl bg-[#FC8019] px-3.5 py-2 text-xs font-bold text-white hover:bg-[#e86e0c]"
            >
              <ShoppingBag className="h-3.5 w-3.5" />
              Import to My Cart
            </button>
          </div>
        )}
      </div>

      <div className="rounded-2xl border border-stone-200 bg-white p-4 shadow-sm space-y-3">
        <div className="grid grid-cols-2 gap-3">
          <div>
            <label className="block text-[11px] font-medium text-stone-600 mb-1">Your Name</label>
            <input
              type="text"
              value={friendName}
              onChange={(e) => setFriendName(e.target.value)}
              className="w-full rounded-xl border border-stone-300 bg-stone-50 px-3 py-2 text-xs text-stone-900"
            />
          </div>
          {!group.restaurant_id && (
            <div>
              <label className="block text-[11px] font-medium text-stone-600 mb-1">Choose Restaurant</label>
              <select
                value={selectedRestId}
                onChange={(e) => setSelectedRestId(e.target.value)}
                className="w-full rounded-xl border border-stone-300 bg-stone-50 px-3 py-2 text-xs text-stone-900"
              >
                {restaurants.map((r) => (
                  <option key={r.id} value={r.id}>
                    {r.name} ({r.cuisine})
                  </option>
                ))}
              </select>
            </div>
          )}
        </div>

        {msg && <div className="text-xs font-medium text-emerald-700">{msg}</div>}
        {error && <div className="text-xs font-medium text-rose-600">{error}</div>}

        <div className="max-h-72 overflow-y-auto space-y-2 pr-1">
          {dishes.slice(0, 15).map((d) => (
            <div
              key={d.id}
              className="flex items-center justify-between rounded-xl border border-stone-200 bg-stone-50/70 px-3 py-2.5 text-xs"
            >
              <div className="space-y-0.5">
                <div className="flex items-center gap-2 font-semibold text-stone-900">
                  <VegBadge vegType={d.veg_type} jain={d.jain_friendly} />
                  {d.name}
                </div>
                <div className="text-[11px] text-stone-500">
                  ₹{d.price} · Spice {d.spice_level}/5 · ETA {d.delivery_eta_minutes}m
                </div>
              </div>
              <button
                type="button"
                onClick={() => void handleAddDish(d.id)}
                className="inline-flex items-center gap-1 rounded-xl border border-emerald-600 bg-white px-3 py-1.5 text-xs font-bold text-emerald-700 shadow-xs hover:bg-emerald-50"
              >
                <Plus className="h-3.5 w-3.5" /> ADD
              </button>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
