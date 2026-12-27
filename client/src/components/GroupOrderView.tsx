import { useEffect, useState } from 'react';
import { Copy, Check, Users, Plus, ShoppingBag, ArrowLeft } from 'lucide-react';
import { api } from '../api';
import type { DishWithSafety, GroupOrder, RestaurantItem } from '../types';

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
        setMsg('All group items imported to your cart! Tell Genie "preview order" to checkout.');
      }
      onImportedToCart?.();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Import failed');
    }
  }

  if (!group) {
    return (
      <div className="p-4 text-sm text-stone-400">
        {error ? <span className="text-rose-400">{error}</span> : 'Loading group order room...'}
      </div>
    );
  }

  const groupTotal = group.participants
    .flatMap((p) => p.items)
    .reduce((sum, i) => sum + i.unit_price * i.quantity, 0);

  return (
    <div className="space-y-3 text-sm">
      {!isHostView && onExitShareMode && (
        <button
          type="button"
          onClick={onExitShareMode}
          className="inline-flex items-center gap-1.5 text-xs text-orange-400 hover:text-orange-300"
        >
          <ArrowLeft className="h-3.5 w-3.5" /> Back to Twiggy Genie App
        </button>
      )}

      <div className="rounded-xl border border-stone-800 bg-stone-900/90 p-3.5">
        <div className="flex items-center justify-between gap-2">
          <div>
            <div className="flex items-center gap-2 font-semibold text-stone-100">
              <Users className="h-4 w-4 text-orange-400" />
              Group Order · {group.code}
            </div>
            <p className="text-xs text-stone-400 mt-0.5">
              Host: {group.host_name} · {group.city}{' '}
              {group.restaurant_name ? `· ${group.restaurant_name}` : '· Pick first dish to lock restaurant'}
            </p>
          </div>
          <button
            type="button"
            onClick={copyLink}
            className="inline-flex items-center gap-1.5 rounded-lg border border-stone-700 bg-stone-950 px-2.5 py-1.5 text-xs font-medium text-stone-200 hover:border-orange-500"
          >
            {copied ? <Check className="h-3.5 w-3.5 text-emerald-400" /> : <Copy className="h-3.5 w-3.5" />}
            {copied ? 'Copied Link' : 'Share Link'}
          </button>
        </div>

        <div className="mt-3 space-y-2">
          {group.participants.length === 0 ? (
            <p className="text-xs text-stone-500">No items added yet. Share the link with friends!</p>
          ) : (
            group.participants.map((p) => (
              <div key={p.id} className="rounded-lg bg-stone-950/70 px-3 py-2 text-xs">
                <span className="font-semibold text-amber-300">{p.name}:</span>{' '}
                <span className="text-stone-300">
                  {p.items.map((i) => `${i.quantity}× ${i.dish_name} (₹${i.unit_price})`).join(', ')}
                </span>
              </div>
            ))
          )}
        </div>

        {isHostView && group.participants.length > 0 && (
          <div className="mt-3 flex items-center justify-between border-t border-stone-800 pt-2.5">
            <span className="text-xs font-semibold text-stone-200">Group Subtotal: ₹{groupTotal}</span>
            <button
              type="button"
              onClick={handleImport}
              className="inline-flex items-center gap-1.5 rounded-lg bg-orange-500 px-3 py-1.5 text-xs font-semibold text-stone-950 hover:bg-orange-400"
            >
              <ShoppingBag className="h-3.5 w-3.5" />
              Import to My Cart
            </button>
          </div>
        )}
      </div>

      <div className="rounded-xl border border-stone-800 bg-stone-900/80 p-3 space-y-2.5">
        <div className="grid grid-cols-2 gap-2">
          <div>
            <label className="block text-[11px] text-stone-400 mb-1">Your Name</label>
            <input
              type="text"
              value={friendName}
              onChange={(e) => setFriendName(e.target.value)}
              className="w-full rounded-lg border border-stone-700 bg-stone-950 px-2.5 py-1.5 text-xs text-stone-100"
            />
          </div>
          {!group.restaurant_id && (
            <div>
              <label className="block text-[11px] text-stone-400 mb-1">Choose Restaurant</label>
              <select
                value={selectedRestId}
                onChange={(e) => setSelectedRestId(e.target.value)}
                className="w-full rounded-lg border border-stone-700 bg-stone-950 px-2.5 py-1.5 text-xs text-stone-100"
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

        {msg && <div className="text-xs text-emerald-400">{msg}</div>}
        {error && <div className="text-xs text-rose-400">{error}</div>}

        <div className="max-h-56 overflow-y-auto space-y-1.5 pr-1">
          {dishes.slice(0, 15).map((d) => (
            <div
              key={d.id}
              className="flex items-center justify-between rounded-lg border border-stone-800 bg-stone-950/60 px-2.5 py-2 text-xs"
            >
              <div>
                <div className="font-medium text-stone-200">{d.name}</div>
                <div className="text-[11px] text-stone-500">
                  ₹{d.price} · {d.veg_type} {d.jain_friendly ? '· Jain' : ''} · spice {d.spice_level}/5
                </div>
              </div>
              <button
                type="button"
                onClick={() => void handleAddDish(d.id)}
                className="inline-flex items-center gap-1 rounded-md bg-stone-800 px-2 py-1 text-[11px] font-medium text-amber-300 hover:bg-stone-700"
              >
                <Plus className="h-3 w-3" /> Add
              </button>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
