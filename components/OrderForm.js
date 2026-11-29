'use client';
import { useMemo, useState } from 'react';
import { useDismiss } from '@/lib/useDismiss';
import { supabase } from '@/lib/supabase';
import { useScrollLock } from '@/lib/useScrollLock';
import { CONFIG, money } from '@/lib/config';
import { normalizeOptions } from '@/lib/options';

const thinScroll = '[scrollbar-width:thin] [scrollbar-color:var(--edge)_transparent]';

function Stepper({ name, value, onMinus, onPlus }) {
  return (
    <div className="flex flex-none items-center rounded-lg border border-edge bg-chip p-0.5">
      <button type="button" onClick={onMinus} aria-label={`Remove one ${name}`} className="h-7 w-7 rounded-md border border-edge bg-card text-base font-semibold leading-none active:scale-95">−</button>
      <span className="min-w-7 text-center text-sm font-semibold tabular-nums">{value}</span>
      <button type="button" onClick={onPlus} aria-label={`Add one ${name}`} className="h-7 w-7 rounded-md bg-accent text-base font-semibold leading-none text-on-accent active:scale-95">+</button>
    </div>
  );
}

function VegDot({ veg }) {
  const c = veg ? 'border-emerald-600' : 'border-red-600';
  const d = veg ? 'bg-emerald-600' : 'bg-red-600';
  return (
    <span className={`grid h-4 w-4 flex-none place-items-center rounded-[3px] border-2 ${c}`} role="img" aria-label={veg ? 'Veg' : 'Non-veg'}>
      <span className={`h-1.5 w-1.5 rounded-full ${d}`} />
    </span>
  );
}

function PickRow({ m, qty, onAdd, onMinus }) {
  return (
    <div className={`flex items-center gap-3 rounded-xl px-2.5 py-2 transition-colors ${qty > 0 ? 'bg-accent/10' : 'hover:bg-chip'}`}>
      <VegDot veg={m.is_veg} />
      <div className="min-w-0 flex-1">
        <p className="truncate text-sm font-medium leading-snug">{m.name}</p>
        <p className="text-xs tabular-nums text-muted">{money(m.price)}</p>
      </div>
      {qty === 0 ? (
        <button
          type="button"
          onClick={onAdd}
          aria-label={`Add ${m.name}`}
          className="h-8 flex-none rounded-lg border border-accent px-3.5 text-xs font-bold uppercase tracking-wide text-accent transition hover:bg-accent hover:text-on-accent active:scale-95"
        >
          + Add
        </button>
      ) : (
        <Stepper name={m.name} value={qty} onMinus={onMinus} onPlus={onAdd} />
      )}
    </div>
  );
}

export default function OrderForm({ order, phone = '', menu, onClose, onSaved }) {
  useScrollLock(true);
  const [table, setTable] = useState(order?.table_number || '');
  const [name, setName] = useState(order?.customer_name || '');
  const [ph, setPh] = useState(phone);
  const [note, setNote] = useState(order?.note || '');
  const [lines, setLines] = useState(
    (order?.order_items || []).map((i) => ({
      name: i.item_name,
      price: Number(i.price),
      quantity: i.quantity,
      options_text: i.options_text ?? null,
      note: i.note ?? null,
    }))
  );
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [q, setQ] = useState('');
  const [cat, setCat] = useState('all');

  // Click outside / Esc closes the form (asks first if something was typed)
  const [startSnap] = useState(() => JSON.stringify([table, name, ph, note, lines]));
  const dirty = JSON.stringify([table, name, ph, note, lines]) !== startSnap;
  function requestClose() {
    if (dirty && !window.confirm('Discard your changes?')) return;
    onClose();
  }
  const dismiss = useDismiss(requestClose);

  const subtotal = lines.reduce((a, l) => a + l.price * l.quantity, 0);
  const tax = Math.round(subtotal * CONFIG.taxRate * 100) / 100;
  const total = subtotal + tax;

  // Dishes the owner can add by hand (customizable dishes are ordered by guests)
  const addable = useMemo(() => menu.filter((m) => !normalizeOptions(m.options)), [menu]);
  const cats = useMemo(() => [...new Set(addable.map((m) => m.category || 'Other'))], [addable]);
  const activeCat = cat === 'all' || cats.includes(cat) ? cat : 'all';

  const pickable = useMemo(() => {
    const needle = q.trim().toLowerCase();
    const groups = new Map();
    for (const m of addable) {
      const c = m.category || 'Other';
      if (activeCat !== 'all' && c !== activeCat) continue;
      if (needle && !String(m.name).toLowerCase().includes(needle)) continue;
      if (!groups.has(c)) groups.set(c, []);
      groups.get(c).push(m);
    }
    return [...groups.entries()];
  }, [addable, q, activeCat]);
  const hiddenCustom = menu.length - addable.length;

  // How many of a plain dish are already on this order (so the picker can show a stepper)
  const plainIndex = (name) => lines.findIndex((l) => l.name === name && !l.options_text && !l.note);
  const plainQty = (name) => {
    const i = plainIndex(name);
    return i >= 0 ? lines[i].quantity : 0;
  };

  function addItem(id) {
    const m = menu.find((x) => String(x.id) === id);
    if (!m) return;
    setLines((ls) => {
      const i = ls.findIndex((l) => l.name === m.name && !l.options_text && !l.note);
      if (i >= 0) return ls.map((l, j) => (j === i ? { ...l, quantity: l.quantity + 1 } : l));
      return [...ls, { name: m.name, price: Number(m.price), quantity: 1, options_text: null, note: null }];
    });
  }

  const qty = (i, d) =>
    setLines((ls) => ls.map((l, j) => (j === i ? { ...l, quantity: l.quantity + d } : l)).filter((l) => l.quantity > 0));

  function fail() {
    setBusy(false);
    setError('Could not save. Check your connection and try again.');
  }

  async function save() {
    if (!String(table).trim()) return setError('Enter a table number.');
    if (!name.trim()) return setError('Enter the customer name.');
    if (!lines.length) return setError('Add at least one item.');
    if (ph && !/^\d{10}$/.test(ph)) return setError('Phone number should be 10 digits.');
    setBusy(true);
    setError('');

    const fields = {
      table_number: String(table).trim(),
      customer_name: name.trim(),
      note: note.trim() || null,
      subtotal,
      tax,
      total,
    };
    let id = order?.id;
    if (id) {
      const { error: e } = await supabase.from('orders').update(fields).eq('id', id);
      if (e) return fail();
      await supabase.from('order_items').delete().eq('order_id', id);
    } else {
      const { data, error: e } = await supabase.from('orders').insert(fields).select().single();
      if (e) return fail();
      id = data.id;
    }
    const { error: e2 } = await supabase
      .from('order_items')
      .insert(
        lines.map((l) => ({
          order_id: id,
          item_name: l.name,
          price: l.price,
          quantity: l.quantity,
          options_text: l.options_text ?? null,
          note: l.note ?? null,
        }))
      );
    if (e2) return fail();

    if (ph) await supabase.from('order_contacts').upsert({ order_id: id, phone: ph });
    else await supabase.from('order_contacts').delete().eq('order_id', id);

    setBusy(false);
    onSaved();
  }

  const input = 'w-full rounded-xl border border-edge bg-card p-3 text-base outline-none focus:border-accent focus:ring-2 focus:ring-accent/30 md:text-sm';
  return (
    <div className="scrim anim-scrim fixed inset-0 z-50 flex items-end justify-center sm:items-center" role="dialog" aria-modal="true" {...dismiss}>
      <div className="anim-modal max-h-[92dvh] w-full max-w-lg overflow-y-auto overscroll-contain rounded-t-3xl border border-edge bg-card p-4 shadow-sheet [scrollbar-width:thin] [scrollbar-color:var(--edge)_transparent] sm:rounded-3xl sm:p-5">
        <h2 className="mb-3 text-xl font-semibold">{order ? `Edit order #${order.id}` : 'New order'}</h2>

        <div className="grid grid-cols-2 gap-3">
          <div>
            <label htmlFor="of-table" className="mb-1 block text-sm font-medium">Table</label>
            <input id="of-table" className={input} value={table} onChange={(e) => setTable(e.target.value)} maxLength={6} />
          </div>
          <div>
            <label htmlFor="of-name" className="mb-1 block text-sm font-medium">Customer name</label>
            <input id="of-name" className={input} value={name} onChange={(e) => setName(e.target.value)} maxLength={40} />
          </div>
        </div>
        <label htmlFor="of-phone" className="mb-1 mt-3 block text-sm font-medium">Phone (optional)</label>
        <input id="of-phone" className={input} value={ph} onChange={(e) => setPh(e.target.value)} inputMode="numeric" maxLength={10} />
        <label htmlFor="of-note" className="mb-1 mt-3 block text-sm font-medium">Kitchen note (optional)</label>
        <input id="of-note" className={input} value={note} onChange={(e) => setNote(e.target.value)} maxLength={200} />

        {/* Items on this order */}
        <div className="mb-2 mt-5 flex items-center gap-2">
          <h3 className="text-sm font-semibold">Items</h3>
          {lines.length > 0 && (
            <span className="rounded-full bg-accent/15 px-2 py-0.5 text-[11px] font-bold tabular-nums text-accent">
              {lines.reduce((a, l) => a + l.quantity, 0)}
            </span>
          )}
        </div>
        {lines.length === 0 ? (
          <p className="rounded-xl border border-dashed border-edge px-3 py-4 text-center text-sm text-muted">
            No items yet. Pick dishes from the list below.
          </p>
        ) : (
          <div className="space-y-2">
            {lines.map((l, i) => (
              <div key={`${l.name}|${l.options_text || ''}|${i}`} className="flex items-center gap-3 rounded-xl border border-edge bg-chip/60 px-3 py-2.5">
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-sm font-medium">{l.name}</span>
                  {l.options_text && <span className="block truncate text-xs text-muted">{l.options_text}</span>}
                  {l.note && <span className="block truncate text-xs text-accent">Note: {l.note}</span>}
                  <span className="block text-xs tabular-nums text-muted">{money(l.price)} each</span>
                </span>
                <Stepper name={l.name} value={l.quantity} onMinus={() => qty(i, -1)} onPlus={() => qty(i, 1)} />
                <span className="w-16 text-right text-sm font-semibold tabular-nums">{money(l.price * l.quantity)}</span>
              </div>
            ))}
          </div>
        )}

        {/* Dish picker */}
        <h3 className="mb-2 mt-5 text-sm font-semibold">Add dishes</h3>
        <div className="relative">
          <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-muted" aria-hidden="true">
            <circle cx="11" cy="11" r="7" />
            <path d="M21 21l-4.3-4.3" />
          </svg>
          <input
            type="search"
            value={q}
            onChange={(e) => setQ(e.target.value)}
            placeholder="Search dishes to add"
            aria-label="Search dishes to add"
            className="w-full rounded-xl border border-edge bg-card py-2.5 pl-9 pr-3 text-base outline-none focus:border-accent focus:ring-2 focus:ring-accent/30 md:text-sm"
          />
        </div>

        {cats.length > 1 && (
          <div className="no-scrollbar -mx-1 mt-2.5 flex gap-2 overflow-x-auto px-1 py-0.5">
            {['all', ...cats].map((c) => (
              <button
                key={c}
                type="button"
                onClick={() => setCat(c)}
                aria-pressed={activeCat === c}
                className={`flex-none whitespace-nowrap rounded-full px-3.5 py-1.5 text-xs font-semibold transition active:scale-95 ${
                  activeCat === c ? 'bg-accent text-on-accent' : 'border border-edge bg-card text-muted hover:bg-chip'
                }`}
              >
                {c === 'all' ? 'All' : c}
              </button>
            ))}
          </div>
        )}

        <div className={`mt-2.5 max-h-72 overflow-y-auto overscroll-contain rounded-xl border border-edge bg-card p-1 ${thinScroll}`}>
          {menu.length === 0 && <p className="p-3 text-sm text-muted">No dishes found. Add dishes in Menu first (and make sure they are switched on).</p>}
          {menu.length > 0 && pickable.length === 0 && <p className="p-4 text-center text-sm text-muted">{q ? 'No dish matches your search.' : 'No dishes can be added here.'}</p>}
          {pickable.map(([c, list]) => (
            <div key={c}>
              <div className="sticky -top-1 z-[1] flex items-center justify-between bg-card px-2.5 pb-1 pt-2 text-[11px] font-semibold uppercase tracking-wider text-muted backdrop-blur">
                <span>{c}</span>
                <span className="tabular-nums opacity-70">{list.length}</span>
              </div>
              {list.map((m) => (
                <PickRow
                  key={m.id}
                  m={m}
                  qty={plainQty(m.name)}
                  onAdd={() => addItem(String(m.id))}
                  onMinus={() => {
                    const i = plainIndex(m.name);
                    if (i >= 0) qty(i, -1);
                  }}
                />
              ))}
            </div>
          ))}
        </div>
        {hiddenCustom > 0 && (
          <p className="mt-2 px-1 text-xs text-muted">{hiddenCustom} customizable dish{hiddenCustom === 1 ? '' : 'es'} (pizza etc.) are ordered by guests from the menu.</p>
        )}

        {/* Sticky footer: total + buttons always visible */}
        <div className="sticky -bottom-4 z-10 -mx-4 -mb-4 mt-5 border-t border-edge bg-card px-4 pb-4 pt-3 sm:-bottom-5 sm:-mx-5 sm:-mb-5 sm:px-5 sm:pb-5">
          <div className="flex items-center justify-between text-lg font-semibold">
            <span>Total (incl. tax)</span>
            <span className="tabular-nums text-accent">{money(total)}</span>
          </div>
          {error && <p role="alert" className="mt-2 text-sm text-red-600">{error}</p>}
          <div className="mt-3 flex gap-2">
            <button onClick={onClose} className="flex-1 rounded-xl border border-edge bg-card p-3 font-semibold hover:bg-chip">Cancel</button>
            <button onClick={save} disabled={busy} className="flex-1 rounded-xl bg-accent p-3 font-semibold text-on-accent disabled:opacity-60">
              {busy ? 'Saving…' : 'Save order'}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}