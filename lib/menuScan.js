// Small helpers shared by the Scan Menu screen (browser) and /api/menu-scan (server).

// "Paneer Tikka!" and "paneer  tikka" count as the same dish.
export const normName = (s) => String(s ?? '').toLowerCase().replace(/[^a-z0-9]+/g, '');

// Menus often print headings in ALL CAPS ("STARTERS"). Show them as "Starters"; everything else stays exactly as printed.
function tidyCategory(s) {
  const t = String(s ?? '').replace(/\s+/g, ' ').trim().slice(0, 60);
  if (!t) return 'Other';
  const shouting = t === t.toUpperCase() && /[A-Z]/.test(t);
  return shouting ? t.toLowerCase().replace(/(^|[\s&/(-])([a-z])/g, (_, a, b) => a + b.toUpperCase()) : t;
}

// Cleans whatever the AI returned so the screen never has to deal with odd values.
export function cleanItems(raw) {
  if (!Array.isArray(raw)) return [];
  const out = [];
  for (const r of raw.slice(0, 300)) {
    const name = String(r?.name ?? '').replace(/\s+/g, ' ').trim().slice(0, 120);
    if (!name) continue;
    const n = typeof r?.price === 'number' ? r.price : parseFloat(String(r?.price ?? '').replace(/[^0-9.]/g, ''));
    const price = Number.isFinite(n) && n > 0 && n <= 100000 ? Math.round(n * 100) / 100 : null; // null = could not read it
    out.push({
      name,
      price,
      category: tidyCategory(r?.category),
      is_veg: r?.is_veg !== false,
      veg_known: r?.veg_known === true,
      description: String(r?.description ?? '').replace(/\s+/g, ' ').trim().slice(0, 300),
    });
  }
  return out;
}