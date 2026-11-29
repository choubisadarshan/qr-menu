'use client';
import { useMemo, useState } from 'react';
import ThemeToggle from '@/components/ThemeToggle';
import { CONFIG, money } from '@/lib/config';
import { normalizeOptions, optionsHint } from '@/lib/options';
import { isAddon } from '@/lib/addons';
import { VegMark, Ornament, Thumb, ChevronRight } from '@/components/customer/shared';

const sectionId = (c) => `cat-${String(c).toLowerCase().replace(/[^a-z0-9]+/g, '-')}`;

function DishCard({ m, qty, onAdd, onCustomize }) {
  const opts = normalizeOptions(m.options);
  const custom = !!opts;
  return (
    <article className="flex items-start justify-between gap-3 rounded-card border border-line bg-card p-3.5 shadow-card">
      {/* Left: name, description, price */}
      <div className="min-w-0 flex-1">
        <div className="mb-1 flex items-center gap-2">
          <VegMark veg={m.is_veg} />
          <h3 className="font-display text-[15px] font-bold leading-snug">{m.name}</h3>
        </div>
        {custom && (
          <div className="mb-1 flex items-center gap-1.5 text-[11px] font-medium text-accent">
            <span className="inline-block h-1.5 w-1.5 flex-none rounded-full bg-accent" />
            <span>{optionsHint(opts)}</span>
          </div>
        )}
        <p className="mb-3 line-clamp-3 text-xs leading-relaxed text-muted">{m.description}</p>
        <div className="flex flex-wrap items-center gap-2">
          {custom ? (
            <span className="text-xs font-semibold text-muted">
              From <strong className="text-base font-bold text-ink">{money(m.price)}</strong>
            </span>
          ) : (
            <span className="text-base font-bold tabular-nums">{money(m.price)}</span>
          )}
          {m.tag && (
            <span className="rounded bg-accent/10 px-1.5 py-0.5 text-[10px] font-bold uppercase tracking-wider text-accent">
              {m.tag}
            </span>
          )}
        </div>
      </div>

      {/* Right: photo with the Add button tucked under it */}
      <div className="flex w-24 flex-none flex-col items-center">
        <Thumb m={m} className="h-24 w-24 text-3xl" />
        <button
          onClick={() => (custom ? onCustomize(m) : onAdd(m))}
          aria-label={custom ? `Customize ${m.name}` : `Add ${m.name}`}
          className="relative z-10 -mt-3 flex w-[88%] items-center justify-center gap-1.5 rounded-btn border border-accent bg-card py-1.5 text-[11px] font-bold uppercase tracking-wide text-accent shadow-card transition hover:bg-accent hover:text-on-accent active:scale-95"
        >
          <span>{custom ? '+ Customize' : '+ Add'}</span>
          {qty > 0 && (
            <span className="rounded-full bg-accent px-1.5 text-[10px] font-bold leading-4 text-on-accent">{qty}</span>
          )}
        </button>
      </div>
    </article>
  );
}

export default function MenuScreen({
  table,
  menu: fullMenu,
  loading,
  loadError,
  qtyByDish,
  cartCount,
  cartSubtotal,
  vegOnly,
  setVegOnly,
  activeOrders,
  hasOrders,
  onAdd,
  onCustomize,
  onBasket,
  onStatus,
}) {
  const [active, setActive] = useState('all');
  const [nonVegOnly, setNonVegOnly] = useState(false);
  const [query, setQuery] = useState('');
  // Add-ons (extra pav, butter...) are not shown here. Guests get them on the "My orders" screen, matched to their dish.
  const menu = useMemo(() => fullMenu.filter((m) => !isAddon(m)), [fullMenu]);

  // Apply the Veg / Non-veg filter and the search text
  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return menu.filter((m) => {
      if (vegOnly && !m.is_veg) return false;
      if (nonVegOnly && m.is_veg) return false;
      if (!q) return true;
      return [m.name, m.description, m.category, m.tag].some((v) => String(v || '').toLowerCase().includes(q));
    });
  }, [menu, vegOnly, nonVegOnly, query]);

  // Categories that still have dishes under the current filter (these become the pills)
  const allCategories = useMemo(() => [...new Set(filtered.map((m) => m.category))], [filtered]);

  // If the chosen category has no dishes after switching Veg / Non-veg, fall back to "All items"
  const current = active === 'all' || allCategories.includes(active) ? active : 'all';

  // "All items" -> every category. A category pill -> only that category.
  const sections = useMemo(() => {
    const order = [];
    const map = {};
    for (const m of filtered) {
      if (current !== 'all' && m.category !== current) continue;
      if (!map[m.category]) {
        map[m.category] = [];
        order.push(m.category);
      }
      map[m.category].push(m);
    }
    return order.map((c) => ({ name: c, id: sectionId(c), items: map[c] }));
  }, [filtered, current]);

  function pickCategory(cat) {
    setActive(cat);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }

  function toggleVeg() {
    setNonVegOnly(false);
    setVegOnly(!vegOnly);
  }

  function toggleNonVeg() {
    setVegOnly(false);
    setNonVegOnly(!nonVegOnly);
  }

  // Small Veg / Non-veg chips that sit inside the search bar
  const dietChip = (on, tone) =>
    `flex flex-none items-center gap-1.5 whitespace-nowrap rounded-full border px-2.5 py-1 text-[11px] font-semibold transition active:scale-95 ${
      on
        ? tone === 'veg'
          ? 'border-ok bg-ok text-on-ok'
          : 'border-nonveg bg-nonveg text-white'
        : 'border-white/15 bg-white/10 text-hero-ink'
    }`;

  const pill = (on) =>
    `whitespace-nowrap rounded-full px-4 py-2 text-xs font-semibold transition-all duration-150 ${
      on ? 'bg-accent text-on-accent shadow-sm' : 'border border-line bg-card text-muted hover:bg-chip'
    }`;

  return (
    <div className="relative mx-auto flex min-h-screen w-full max-w-[440px] flex-col bg-bg pb-28 shadow-xl">
      {/* Hero header (compact) */}
      <header className="relative rounded-b-[1.5rem] bg-hero px-5 pb-4 pt-3.5 text-hero-ink shadow-md">
        <div className="flex items-center justify-between text-xs font-semibold uppercase opacity-95">
          <span className="flex items-center gap-1.5 tracking-[0.2em]">
            <span className="inline-block h-2 w-2 animate-pulse rounded-full bg-emerald-400" />
            Table {table}
          </span>
          <div className="flex items-center gap-2">
            {hasOrders && (
              <button
                onClick={onStatus}
                className="rounded-full bg-white/10 px-3 py-1.5 text-[11px] font-semibold normal-case tracking-normal transition hover:bg-white/20 active:scale-95"
              >
                My orders
                {activeOrders > 0 && (
                  <span className="ml-1.5 rounded-full bg-accent px-1.5 py-0.5 text-[10px] text-on-accent">{activeOrders}</span>
                )}
              </button>
            )}
            <ThemeToggle tone="hero" />
          </div>
        </div>
        <div className="-mt-1 text-center">
          <h1 className="font-display text-2xl font-medium leading-tight tracking-tight">{CONFIG.name}</h1>
          <Ornament className="my-1.5" />
          <p className="mx-auto max-w-[300px] text-[11px] leading-snug opacity-80">
            Pick your dishes, order from your seat, and pay at the counter.
          </p>
        </div>

        {/* Search with Veg / Non-veg filters */}
        <div className="mt-3.5 flex items-center gap-2 rounded-full border border-white/15 bg-white/10 py-1.5 pl-3.5 pr-1.5 backdrop-blur-sm focus-within:border-gold/70">
          <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" className="flex-none opacity-70" aria-hidden="true">
            <circle cx="11" cy="11" r="7" />
            <path d="M21 21l-4.3-4.3" />
          </svg>
          <input
            type="search"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Search dishes"
            aria-label="Search dishes"
            enterKeyHint="search"
            autoComplete="off"
            className="min-w-0 flex-1 appearance-none border-0 bg-transparent py-1 text-xs text-hero-ink shadow-none placeholder:text-hero-ink/60 focus:outline-none [&::-webkit-search-cancel-button]:hidden [&::-webkit-search-decoration]:hidden"
          />
          {query && (
            <button
              onClick={() => setQuery('')}
              aria-label="Clear search"
              className="grid h-5 w-5 flex-none place-items-center rounded-full bg-white/15 text-[11px] leading-none text-hero-ink active:scale-95"
            >
              ×
            </button>
          )}
          <button onClick={toggleVeg} aria-pressed={vegOnly} className={dietChip(vegOnly, 'veg')}>
            <span className="inline-block h-2 w-2 rounded-full bg-emerald-500 ring-1 ring-white/70" />
            Veg
          </button>
          <button onClick={toggleNonVeg} aria-pressed={nonVegOnly} className={dietChip(nonVegOnly, 'nonveg')}>
            <span className="inline-block h-2 w-2 rounded-full bg-red-500 ring-1 ring-white/70" />
            Non-veg
          </button>
        </div>
      </header>

      {/* Category pills: sticky, swipe sideways, tap to show only that category */}
      <nav aria-label="Menu categories" className="sticky top-0 z-30 bg-bg/95 px-4 pb-2.5 pt-3.5 backdrop-blur-md">
        <div className="relative">
          <div className="no-scrollbar flex items-center gap-2 overflow-x-auto py-0.5 pr-8">
            <button onClick={() => pickCategory('all')} aria-pressed={current === 'all'} className={pill(current === 'all')}>
              All items
            </button>
            {allCategories.map((c) => (
              <button key={c} onClick={() => pickCategory(c)} aria-pressed={current === c} className={pill(current === c)}>
                {c}
              </button>
            ))}
          </div>
          <div className="pointer-events-none absolute right-0 top-0 h-full w-8 bg-gradient-to-l from-bg to-transparent" aria-hidden="true" />
        </div>
      </nav>

      <main className="space-y-7 px-4 pt-3">
        {loading && (
          <div className="space-y-3" aria-hidden="true">
            {[0, 1, 2].map((i) => (
              <div key={i} className="h-32 animate-pulse rounded-card bg-chip" />
            ))}
          </div>
        )}
        {loadError && <p className="py-10 text-center text-nonveg">{loadError}</p>}
        {!loading && !loadError && sections.length === 0 && (
          <p className="py-12 text-center text-sm text-muted">No dishes match your search or filter.</p>
        )}

        {sections.map((s) => (
          <section key={s.id} id={s.id} data-cat={s.name} className="space-y-3.5">
            <div className="flex items-center justify-between border-b border-line pb-1.5">
              <h2 className="font-display text-lg font-bold tracking-tight">{s.name}</h2>
              {s.items.some((m) => normalizeOptions(m.options)) && (
                <span className="text-[11px] font-semibold uppercase tracking-wider text-accent">Customizable</span>
              )}
            </div>
            {s.items.map((m) => (
              <DishCard key={m.id} m={m} qty={qtyByDish[m.id] || 0} onAdd={onAdd} onCustomize={onCustomize} />
            ))}
          </section>
        ))}
      </main>

      {/* Floating order bar */}
      <div className="fixed inset-x-0 bottom-0 z-40 mx-auto max-w-[440px] bg-gradient-to-t from-bg via-bg/95 to-transparent px-4 pb-4 pt-2">
        <div className="flex items-center justify-between rounded-card border border-white/10 bg-bar p-3.5 text-white shadow-xl">
          <div className="flex items-center gap-3">
            <div className="flex h-8 w-8 items-center justify-center rounded-full bg-accent text-xs font-bold text-on-accent shadow-sm">
              {cartCount}
            </div>
            <div>
              <div className="text-[11px] font-medium opacity-75">Table {table} Order</div>
              <div className="text-sm font-bold tabular-nums">{money(cartSubtotal)}</div>
            </div>
          </div>
          <button
            onClick={onBasket}
            className="inline-flex items-center gap-1.5 rounded-tile bg-accent px-4 py-2 text-xs font-semibold text-on-accent shadow-sm transition hover:bg-accent-hover active:scale-95"
          >
            View Table Order
            <ChevronRight />
          </button>
        </div>
      </div>
    </div>
  );
}