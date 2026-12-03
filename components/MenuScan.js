'use client';
import { useEffect, useMemo, useRef, useState } from 'react';
import { supabase } from '@/lib/supabase';
import { money } from '@/lib/config';
import { normName } from '@/lib/menuScan';
import { Icon, PageHeader, StatCard } from '@/components/owner/ui';
import { Spinner, Dots } from '@/components/Loader';

const MAX_PHOTOS = 12;
const MAX_FILE_MB = 25;

const field =
  'w-full rounded-lg border border-edge bg-chip px-2.5 py-2 text-base outline-none transition-[border-color,box-shadow] focus:border-accent focus:ring-1 focus:ring-accent/40 md:text-sm';

// Shrinks a phone photo to max 2000px JPEG (fast to upload, still sharp enough to read small print).
async function shrink(file, max = 2000) {
  const bitmap = await createImageBitmap(file);
  const scale = Math.min(1, max / Math.max(bitmap.width, bitmap.height));
  const canvas = document.createElement('canvas');
  canvas.width = Math.round(bitmap.width * scale);
  canvas.height = Math.round(bitmap.height * scale);
  canvas.getContext('2d').drawImage(bitmap, 0, 0, canvas.width, canvas.height);
  return new Promise((resolve, reject) =>
    canvas.toBlob((b) => (b ? resolve(b) : reject(new Error('resize failed'))), 'image/jpeg', 0.85)
  );
}

const toBase64 = (blob) =>
  new Promise((resolve, reject) => {
    const r = new FileReader();
    r.onload = () => resolve(String(r.result).split(',')[1]);
    r.onerror = () => reject(new Error('read failed'));
    r.readAsDataURL(blob);
  });

async function scanPhoto(file, token, categories) {
  let image;
  try {
    image = await toBase64(await shrink(file));
  } catch {
    throw new Error('This photo could not be opened. Try a JPG or PNG.');
  }
  const res = await fetch('/api/menu-scan', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
    body: JSON.stringify({ image, mediaType: 'image/jpeg', categories }),
  });
  const body = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(body.error || 'Could not read this photo.');
  return body.items || [];
}

const validPrice = (p) => String(p).trim() !== '' && Number.isFinite(Number(p)) && Number(p) >= 0;

function VegToggle({ value, onChange }) {
  const base = 'rounded-full px-3 py-1 text-xs font-semibold transition-colors';
  return (
    <div role="group" aria-label="Veg or non-veg" className="flex flex-none items-center rounded-full border border-edge bg-card p-0.5">
      <button type="button" onClick={() => onChange(true)} aria-pressed={value} className={`${base} ${value ? 'bg-okbg text-ok' : 'text-muted'}`}>
        Veg
      </button>
      <button type="button" onClick={() => onChange(false)} aria-pressed={!value} className={`${base} ${!value ? 'bg-red-500/15 text-red-600' : 'text-muted'}`}>
        Non-veg
      </button>
    </div>
  );
}

function ReviewRow({ r, status, match, bad, onChange, onRemove }) {
  const same = status === 'same';
  const set = (k) => (e) => onChange({ [k]: e.target.value });
  return (
    <div className={`rounded-2xl border bg-card p-3 shadow-card sm:p-4 ${bad ? 'border-red-500/60' : 'border-edge'} ${same ? 'opacity-60' : ''}`}>
      <div className="flex items-start gap-3">
        <input
          type="checkbox"
          checked={r.checked && !same}
          disabled={same}
          onChange={(e) => onChange({ checked: e.target.checked })}
          aria-label={`Include ${r.name || 'this dish'}`}
          className="mt-2.5 h-5 w-5 flex-none accent-accent"
        />
        <div className="min-w-0 flex-1 space-y-2">
          <div className="flex gap-2">
            <input className={field} value={r.name} onChange={set('name')} placeholder="Dish name" aria-label="Dish name" maxLength={120} />
            <div className="relative w-28 flex-none">
              <span className="pointer-events-none absolute left-2.5 top-1/2 -translate-y-1/2 text-sm text-muted">₹</span>
              <input
                className={`${field} pl-6 tabular-nums ${r.checked && !same && !validPrice(r.price) ? 'border-red-500' : ''}`}
                value={r.price}
                onChange={set('price')}
                inputMode="decimal"
                placeholder="Price"
                aria-label="Price"
              />
            </div>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <input
              className={`${field} min-w-[8rem] flex-1 ${r.checked && !same && !r.category.trim() ? 'border-red-500' : ''}`}
              list="scan-cats"
              value={r.category}
              onChange={set('category')}
              placeholder="Category"
              aria-label="Category"
              maxLength={60}
            />
            <VegToggle value={r.is_veg} onChange={(v) => onChange({ is_veg: v, veg_known: true })} />
            <button
              type="button"
              onClick={onRemove}
              aria-label={`Remove ${r.name || 'this dish'}`}
              className="grid h-9 w-9 flex-none place-items-center rounded-lg text-muted hover:bg-chip hover:text-red-600"
            >
              <Icon name="trash" size={16} />
            </button>
          </div>
          <input className={`${field} text-xs`} value={r.description} onChange={set('description')} placeholder="Description (optional)" aria-label="Description" maxLength={300} />
          <div className="flex flex-wrap gap-1.5 empty:hidden">
            {same && <span className="rounded-full bg-chip px-2.5 py-0.5 text-[11px] font-semibold text-muted">Already on your menu</span>}
            {status === 'update' && (
              <span className="rounded-full bg-warnbg px-2.5 py-0.5 text-[11px] font-semibold text-warn">
                On your menu at {money(match.price)}. Tick to update the price.
              </span>
            )}
            {!same && !r.veg_known && (
              <span className="rounded-full bg-warnbg px-2.5 py-0.5 text-[11px] font-semibold text-warn">Veg / non-veg is a guess. Please check.</span>
            )}
            {!same && r.price === '' && (
              <span className="rounded-full bg-red-500/15 px-2.5 py-0.5 text-[11px] font-semibold text-red-600">Price not readable. Type it in.</span>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}

function PhotoStatus({ p }) {
  if (p.status === 'reading')
    return (
      <span className="flex items-center gap-2 text-xs font-semibold text-accent">
        <Spinner className="h-4 w-4" /> Reading…
      </span>
    );
  if (p.status === 'done') return <span className="text-xs font-semibold text-ok">{p.count} dish{p.count === 1 ? '' : 'es'} found</span>;
  if (p.status === 'error') return <span className="text-xs font-semibold text-red-600">{p.error}</span>;
  return <span className="text-xs text-muted">Waiting</span>;
}

export default function MenuScan({ onOpenMenu }) {
  const [existing, setExisting] = useState([]);
  const [photos, setPhotos] = useState([]);
  const [phase, setPhase] = useState('pick'); // pick | reading | partial | review | done
  const [rows, setRows] = useState([]);
  const [error, setError] = useState('');
  const [saving, setSaving] = useState(false);
  const [result, setResult] = useState(null);
  const results = useRef(new Map()); // photo id -> dishes read from it
  const urls = useRef(new Set());
  const cameraRef = useRef(null);
  const galleryRef = useRef(null);

  useEffect(() => {
    const live = urls.current;
    (async () => {
      const { data } = await supabase.from('menu_items').select('id, name, category, price');
      setExisting(data || []);
    })();
    return () => live.forEach((u) => URL.revokeObjectURL(u));
  }, []);

  const existingCats = useMemo(() => [...new Set(existing.map((m) => m.category).filter(Boolean))], [existing]);
  const byName = useMemo(() => {
    const m = new Map();
    for (const e of existing) {
      const k = normName(e.name);
      if (!m.has(k)) m.set(k, []);
      m.get(k).push(e);
    }
    return m;
  }, [existing]);

  // A scanned dish counts as "already on the menu" when the name AND category match one you already have.
  const matchOf = (r) => (byName.get(normName(r.name)) || []).find((e) => normName(e.category) === normName(r.category)) || null;
  const statusOf = (r) => {
    const m = matchOf(r);
    if (!m) return 'new';
    return validPrice(r.price) && Number(r.price) !== Number(m.price) ? 'update' : 'same';
  };

  const allCats = useMemo(() => [...new Set([...existingCats, ...rows.map((r) => r.category.trim()).filter(Boolean)])], [existingCats, rows]);

  function addFiles(list) {
    setError('');
    const picked = Array.from(list || []).filter((f) => f.type.startsWith('image/'));
    if (picked.length === 0) return setError('Please choose photos (JPG or PNG).');
    const room = MAX_PHOTOS - photos.length;
    const ok = picked.filter((f) => f.size <= MAX_FILE_MB * 1024 * 1024).slice(0, Math.max(0, room));
    if (ok.length < picked.length) setError(`Some photos were skipped (up to ${MAX_PHOTOS} photos, ${MAX_FILE_MB} MB each).`);
    const added = ok.map((file, i) => {
      const url = URL.createObjectURL(file);
      urls.current.add(url);
      return { id: `${Date.now()}-${i}-${Math.random().toString(36).slice(2, 6)}`, file, url, status: 'queued', count: 0, error: '' };
    });
    setPhotos((ps) => [...ps, ...added]);
  }

  function removePhoto(id) {
    setPhotos((ps) => {
      const p = ps.find((x) => x.id === id);
      if (p) {
        URL.revokeObjectURL(p.url);
        urls.current.delete(p.url);
      }
      return ps.filter((x) => x.id !== id);
    });
    results.current.delete(id);
  }

  const patchPhoto = (id, patch) => setPhotos((ps) => ps.map((p) => (p.id === id ? { ...p, ...patch } : p)));

  function buildRows() {
    const catByNorm = new Map(existingCats.map((c) => [normName(c), c]));
    const seen = new Set();
    const out = [];
    for (const p of photos) {
      for (const it of results.current.get(p.id) || []) {
        const category = catByNorm.get(normName(it.category)) || it.category;
        const key = `${normName(it.name)}|${normName(category)}|${it.price}`;
        if (seen.has(key)) continue; // same dish photographed twice
        seen.add(key);
        const row = {
          id: `r${out.length}`,
          name: it.name,
          price: it.price == null ? '' : String(it.price),
          category,
          is_veg: it.is_veg,
          veg_known: it.veg_known,
          description: it.description || '',
          checked: true,
        };
        if (matchOf(row)) row.checked = false; // already on the menu: leave alone unless the owner ticks "update price"
        out.push(row);
      }
    }
    setRows(out);
  }

  async function readPhotos() {
    setError('');
    setPhase('reading');
    const list = photos.filter((p) => !results.current.has(p.id));
    const {
      data: { session },
    } = await supabase.auth.getSession();
    if (!session) {
      setPhase('pick');
      return setError('Your sign-in has expired. Please sign in again.');
    }
    let i = 0;
    const worker = async () => {
      while (i < list.length) {
        const p = list[i++];
        patchPhoto(p.id, { status: 'reading', error: '' });
        try {
          const items = await scanPhoto(p.file, session.access_token, existingCats);
          results.current.set(p.id, items);
          patchPhoto(p.id, { status: 'done', count: items.length });
        } catch (e) {
          patchPhoto(p.id, { status: 'error', error: e.message || 'Could not read this photo.' });
        }
      }
    };
    await Promise.all([worker(), worker()]); // two photos at a time
    const failed = photos.filter((p) => !results.current.has(p.id));
    if (failed.length === 0) {
      buildRows();
      setPhase('review');
    } else setPhase('partial');
  }

  function continueWithRead() {
    buildRows();
    setPhase('review');
  }

  const patchRow = (id, patch) => setRows((rs) => rs.map((r) => (r.id === id ? { ...r, ...patch } : r)));
  const removeRow = (id) => setRows((rs) => rs.filter((r) => r.id !== id));

  // What will happen when the owner taps the button
  const withStatus = rows.map((r) => ({ r, status: statusOf(r), match: matchOf(r) }));
  const toAdd = withStatus.filter((x) => x.r.checked && x.status === 'new');
  const toUpdate = withStatus.filter((x) => x.r.checked && x.status === 'update');
  const invalid = (x) =>
    !x.r.checked || x.status === 'same'
      ? false
      : x.status === 'new'
        ? !x.r.name.trim() || !x.r.category.trim() || !validPrice(x.r.price)
        : !validPrice(x.r.price);
  const problems = withStatus.filter(invalid).length;
  const needAttention = withStatus.filter((x) => x.status !== 'same' && (x.r.price === '' || !x.r.veg_known)).length;

  function setAll(on) {
    setRows((rs) => rs.map((r) => (statusOf(r) === 'same' ? r : { ...r, checked: on })));
  }

  async function save() {
    if (problems > 0 || toAdd.length + toUpdate.length === 0) return;
    setSaving(true);
    setError('');
    let added = 0;
    let updated = 0;
    let failed = 0;
    if (toAdd.length) {
      const { data, error: e } = await supabase
        .from('menu_items')
        .insert(
          toAdd.map(({ r }) => ({
            name: r.name.trim(),
            description: r.description.trim() || null,
            price: Number(r.price),
            category: r.category.trim(),
            is_veg: r.is_veg,
            tag: null,
            emoji: '🍽️',
            available: true,
            image_url: null,
            options: null,
          }))
        )
        .select('id');
      if (e || !data || data.length === 0) {
        setSaving(false);
        return setError('Could not add the dishes. Are you signed in as the owner?');
      }
      added = data.length;
    }
    for (const { r, match } of toUpdate) {
      const { data, error: e } = await supabase.from('menu_items').update({ price: Number(r.price) }).eq('id', match.id).select('id');
      if (e || !data || data.length === 0) failed++;
      else updated++;
    }
    setSaving(false);
    setResult({ added, updated, failed });
    setPhase('done');
  }

  function startOver() {
    urls.current.forEach((u) => URL.revokeObjectURL(u));
    urls.current.clear();
    results.current.clear();
    setPhotos([]);
    setRows([]);
    setResult(null);
    setError('');
    setPhase('pick');
    (async () => {
      const { data } = await supabase.from('menu_items').select('id, name, category, price');
      setExisting(data || []);
    })();
  }

  const header = (
    <PageHeader title="Scan Menu" subtitle="Photograph your printed menu and we add every dish, price and category for you." />
  );

  // ---------- 1. Pick photos ----------
  if (phase === 'pick')
    return (
      <section>
        {header}
        <ol className="mb-4 grid grid-cols-3 gap-2 text-center text-xs font-semibold sm:text-sm">
          {['Take photos', 'Check the list', 'Add to menu'].map((t, i) => (
            <li key={t} className="rounded-xl border border-edge bg-card px-2 py-2.5">
              <span className="mr-1.5 inline-grid h-5 w-5 place-items-center rounded-full bg-accent text-[11px] text-on-accent">{i + 1}</span>
              {t}
            </li>
          ))}
        </ol>

        <div className="rounded-2xl border-2 border-dashed border-edge bg-card p-5 text-center sm:p-8">
          <span className="mx-auto grid h-14 w-14 place-items-center rounded-2xl bg-okbg text-ok">
            <Icon name="camera" size={28} />
          </span>
          <h2 className="mt-3 text-base font-semibold sm:text-lg">Add photos of your menu</h2>
          <p className="mx-auto mt-1 max-w-md text-sm text-muted">One page per photo works best. You can add up to {MAX_PHOTOS} photos.</p>
          <div className="mt-4 flex flex-wrap items-center justify-center gap-2">
            <button type="button" onClick={() => cameraRef.current?.click()} className="flex items-center gap-2 rounded-xl bg-accent px-5 py-2.5 text-sm font-semibold text-on-accent hover:bg-accent-hover">
              <Icon name="camera" size={16} /> Take a photo
            </button>
            <button type="button" onClick={() => galleryRef.current?.click()} className="flex items-center gap-2 rounded-xl border border-edge bg-card px-5 py-2.5 text-sm font-semibold hover:bg-chip">
              <Icon name="plus" size={16} /> Choose from gallery
            </button>
          </div>
          <input ref={cameraRef} type="file" accept="image/*" capture="environment" hidden onChange={(e) => { addFiles(e.target.files); e.target.value = ''; }} />
          <input ref={galleryRef} type="file" accept="image/*" multiple hidden onChange={(e) => { addFiles(e.target.files); e.target.value = ''; }} />
          <ul className="mx-auto mt-4 max-w-md space-y-1 text-left text-xs text-muted">
            <li>• Lay the menu flat and shoot straight on, not at an angle.</li>
            <li>• Use good light and avoid glare on laminated pages.</li>
            <li>• Make sure all the prices are sharp and readable.</li>
          </ul>
        </div>

        {error && <p role="alert" className="mt-3 text-sm text-red-600">{error}</p>}

        {photos.length > 0 && (
          <div className="mt-4">
            <div className="mb-2 text-sm font-semibold">
              {photos.length} photo{photos.length === 1 ? '' : 's'} ready
            </div>
            <div className="grid grid-cols-3 gap-2 sm:grid-cols-4 lg:grid-cols-6">
              {photos.map((p, i) => (
                <div key={p.id} className="relative aspect-[3/4] overflow-hidden rounded-xl border border-edge bg-chip">
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img src={p.url} alt={`Menu page ${i + 1}`} className="h-full w-full object-cover" />
                  <span className="absolute left-1.5 top-1.5 grid h-5 min-w-5 place-items-center rounded-full bg-black/60 px-1 text-[11px] font-bold text-white">{i + 1}</span>
                  <button type="button" onClick={() => removePhoto(p.id)} aria-label={`Remove photo ${i + 1}`} className="absolute right-1.5 top-1.5 grid h-6 w-6 place-items-center rounded-full bg-black/60 text-white hover:bg-black/80">
                    <Icon name="close" size={12} />
                  </button>
                </div>
              ))}
            </div>
            <button type="button" onClick={readPhotos} className="mt-4 flex w-full items-center justify-center gap-2 rounded-xl bg-accent px-5 py-3 text-sm font-semibold text-on-accent hover:bg-accent-hover sm:w-auto">
              <Icon name="check" size={16} /> Read my menu
            </button>
          </div>
        )}

        <div className="mt-6 flex flex-wrap items-center justify-between gap-2 rounded-2xl bg-chip px-4 py-3 text-sm">
          <span className="text-muted">Prefer to type dishes yourself? Manual adding still works in the Menu section.</span>
          <button type="button" onClick={onOpenMenu} className="font-semibold text-accent hover:underline">
            Go to Menu
          </button>
        </div>
      </section>
    );

  // ---------- 2. Reading ----------
  if (phase === 'reading' || phase === 'partial')
    return (
      <section>
        {header}
        <div className="rounded-2xl border border-edge bg-card p-4 shadow-card sm:p-5">
          {phase === 'reading' && (
            <div role="status" className="mb-4 flex items-center gap-3">
              <Spinner className="h-8 w-8" />
              <div>
                <div className="text-sm font-semibold">Reading your menu…</div>
                <div className="text-xs text-muted">This takes a few seconds per page. Please keep this screen open.</div>
              </div>
              <span className="ml-auto"><Dots /></span>
            </div>
          )}
          <ul className="space-y-2">
            {photos.map((p, i) => (
              <li key={p.id} className="flex items-center gap-3 rounded-xl bg-chip p-2">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src={p.url} alt="" className="h-12 w-10 flex-none rounded-lg object-cover" />
                <span className="text-sm font-semibold">Page {i + 1}</span>
                <span className="ml-auto text-right"><PhotoStatus p={p} /></span>
              </li>
            ))}
          </ul>
          {phase === 'partial' && (
            <div className="mt-4 space-y-2">
              <p className="text-sm text-muted">Some pages could not be read. You can try them again, or carry on with the pages that worked.</p>
              <div className="flex flex-wrap gap-2">
                <button type="button" onClick={readPhotos} className="rounded-xl bg-accent px-5 py-2.5 text-sm font-semibold text-on-accent hover:bg-accent-hover">Try again</button>
                {photos.some((p) => results.current.has(p.id)) && (
                  <button type="button" onClick={continueWithRead} className="rounded-xl border border-edge bg-card px-5 py-2.5 text-sm font-semibold hover:bg-chip">Continue with what was read</button>
                )}
                <button type="button" onClick={startOver} className="rounded-xl px-4 py-2.5 text-sm font-semibold text-muted hover:text-ink">Start over</button>
              </div>
            </div>
          )}
        </div>
      </section>
    );

  // ---------- 4. Done ----------
  if (phase === 'done')
    return (
      <section>
        {header}
        <div className="rounded-2xl border border-edge bg-card p-6 text-center shadow-card sm:p-10">
          <span className="mx-auto grid h-14 w-14 place-items-center rounded-full bg-okbg text-ok">
            <Icon name="check" size={28} />
          </span>
          <h2 className="mt-3 text-lg font-semibold">
            {result.added > 0 ? `${result.added} dish${result.added === 1 ? '' : 'es'} added to your menu` : 'Your menu is updated'}
          </h2>
          {result.updated > 0 && <p className="mt-1 text-sm text-muted">{result.updated} price{result.updated === 1 ? '' : 's'} updated.</p>}
          {result.failed > 0 && <p className="mt-1 text-sm text-red-600">{result.failed} price update{result.failed === 1 ? '' : 's'} could not be saved.</p>}
          <p className="mt-1 text-sm text-muted">New dishes show an emoji until you add a photo to each one in the Menu section.</p>
          <div className="mt-5 flex flex-wrap items-center justify-center gap-2">
            <button type="button" onClick={onOpenMenu} className="rounded-xl bg-accent px-5 py-2.5 text-sm font-semibold text-on-accent hover:bg-accent-hover">View menu</button>
            <button type="button" onClick={startOver} className="rounded-xl border border-edge bg-card px-5 py-2.5 text-sm font-semibold hover:bg-chip">Scan another menu</button>
          </div>
        </div>
      </section>
    );

  // ---------- 3. Review ----------
  return (
    <section>
      {header}
      <div className="mb-4 grid grid-cols-2 gap-3 lg:grid-cols-4">
        <StatCard label="Dishes found" value={rows.length} />
        <StatCard label="Ready to add" value={toAdd.length} />
        <StatCard label="Price updates" value={toUpdate.length} />
        <StatCard label="Need a look" value={needAttention} />
      </div>

      {rows.length === 0 ? (
        <div className="rounded-2xl border border-edge bg-card p-6 text-center shadow-card">
          <p className="text-sm font-semibold">No dishes were found in these photos.</p>
          <p className="mt-1 text-sm text-muted">Make sure the menu fills the photo and the text is sharp, then try again.</p>
          <button type="button" onClick={startOver} className="mt-4 rounded-xl bg-accent px-5 py-2.5 text-sm font-semibold text-on-accent hover:bg-accent-hover">Try again</button>
        </div>
      ) : (
        <>
          <p className="mb-3 text-sm text-muted">Check each dish below. Fix anything that looks wrong, untick dishes you don't want, then add them to your menu.</p>
          <div className="mb-3 flex items-center gap-3 text-sm">
            <button type="button" onClick={() => setAll(true)} className="font-semibold text-accent hover:underline">Select all</button>
            <button type="button" onClick={() => setAll(false)} className="font-semibold text-muted hover:text-ink">Select none</button>
          </div>
          <datalist id="scan-cats">
            {allCats.map((c) => (
              <option key={c} value={c} />
            ))}
          </datalist>
          <div className="space-y-2.5">
            {withStatus.map((x) => (
              <ReviewRow
                key={x.r.id}
                r={x.r}
                status={x.status}
                match={x.match}
                bad={invalid(x)}
                onChange={(patch) => patchRow(x.r.id, patch)}
                onRemove={() => removeRow(x.r.id)}
              />
            ))}
          </div>

          {error && <p role="alert" className="mt-3 text-sm text-red-600">{error}</p>}

          <div className="sticky bottom-3 z-10 mt-4 flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-edge bg-card p-3 shadow-sheet">
            <div className="min-w-0 text-sm">
              <span className="font-semibold">{toAdd.length + toUpdate.length} selected</span>
              {problems > 0 && <span className="text-red-600"> · fix {problems} highlighted dish{problems === 1 ? '' : 'es'} or untick {problems === 1 ? 'it' : 'them'}</span>}
            </div>
            <div className="flex gap-2">
              <button type="button" onClick={startOver} disabled={saving} className="rounded-xl border border-edge bg-card px-4 py-2.5 text-sm font-semibold hover:bg-chip disabled:opacity-60">Start over</button>
              <button
                type="button"
                onClick={save}
                disabled={saving || problems > 0 || toAdd.length + toUpdate.length === 0}
                className="rounded-xl bg-accent px-5 py-2.5 text-sm font-semibold text-on-accent hover:bg-accent-hover disabled:opacity-50"
              >
                {saving ? 'Adding…' : toAdd.length > 0 ? `Add ${toAdd.length} to menu${toUpdate.length ? ` + update ${toUpdate.length}` : ''}` : `Update ${toUpdate.length} price${toUpdate.length === 1 ? '' : 's'}`}
              </button>
            </div>
          </div>
        </>
      )}
    </section>
  );
}