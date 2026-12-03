import { NextResponse } from 'next/server';
import { admin } from '@/lib/supabaseAdmin';
import { cleanItems } from '@/lib/menuScan';

const NO_STORE = { 'Cache-Control': 'no-store' };
const fail = (message, status = 400) => NextResponse.json({ error: message }, { status, headers: NO_STORE });

const MODELS = [
  process.env.GEMINI_MODEL || 'gemini-3.8-flash',
  'gemini-3.8-flash-lite',
  'gemini-3.5-flash',
];
const TYPES = new Set(['image/jpeg', 'image/png', 'image/webp', 'image/gif']);
const MAX_BASE64 = 5_000_000; // ~3.7 MB photo. The screen shrinks photos first, so real ones are far smaller.

const SYSTEM = `You read photos of printed restaurant and cafe menus and record every dish exactly as printed.

Rules:
- Copy each dish name exactly as printed (spelling, spacing, capital letters). Never translate, correct or rename a dish.
- price is the number printed next to the dish, in rupees, digits only (no currency symbol). NEVER guess, round, convert or calculate a price. If it is missing or you cannot read it clearly, use null.
- If one dish has several prices for sizes or portions (Half/Full, Small/Medium/Large, Regular/Large), output ONE item per size and put the size in the name in brackets, for example "Margherita Pizza (Regular)" and "Margherita Pizza (Large)".
- category is the section heading the dish is printed under (Starters, Mains, Drinks...). Keep the heading's wording. If the page has no heading, choose the closest category from the existing list you are given, otherwise "Other". When a heading matches a category from the existing list, use the existing spelling.
- is_veg: true for vegetarian, false for non-vegetarian. Use the green or red symbols or the Veg / Non-Veg labels when they are printed, and set veg_known to true. If nothing on the page says, judge from the dish (chicken, mutton, fish, prawn, egg and similar are non-veg, everything else veg) and set veg_known to false.
- description: only text that is actually printed under or beside the dish, otherwise an empty string.
- Include every dish on the page and do not stop early. Read multi-column pages one column at a time.
- Ignore everything that is not a dish: the restaurant name, slogans, addresses, phone numbers, taxes and service charge notes, offers, and page numbers.
- If the photo is not a menu or nothing is readable, return an empty list.`;

const RESPONSE_SCHEMA = {
  type: 'OBJECT',
  properties: {
    items: {
      type: 'ARRAY',
      items: {
        type: 'OBJECT',
        properties: {
          name: { type: 'STRING' },
          price: { type: 'NUMBER', nullable: true },
          category: { type: 'STRING' },
          is_veg: { type: 'BOOLEAN' },
          veg_known: { type: 'BOOLEAN' },
          description: { type: 'STRING' },
        },
        required: ['name', 'price', 'category', 'is_veg', 'veg_known', 'description'],
      },
    },
  },
  required: ['items'],
};

// Only a signed-in owner may use this (every scan costs a little money).
async function isOwner(req) {
  const token = (req.headers.get('authorization') || '').replace(/^Bearer\s+/i, '').trim();
  if (!token) return false;
  const db = admin();
  const { data, error } = await db.auth.getUser(token);
  if (error || !data?.user) return false;
  const { data: staff } = await db.from('staff').select('role').eq('user_id', data.user.id).maybeSingle();
  return staff?.role === 'owner';
}

/**
 * POST /api/menu-scan
 * Body: { image: <base64 jpeg/png/webp>, mediaType, categories?: string[] }
 * Reads ONE menu photo and returns { items: [{ name, price, category, is_veg, veg_known, description }] }.
 * The photo is only read, never stored.
 */
export async function POST(req) {
  try {
    if (!(await isOwner(req))) return fail('Please sign in as the owner.', 401);

    const key = process.env.GEMINI_API_KEY;
    if (!key) return fail('GEMINI_API_KEY is not set on the server.', 500);

    let body;
    try {
      body = await req.json();
    } catch {
      return fail('Bad request.');
    }
    const image = typeof body?.image === 'string' ? body.image.replace(/^data:[^,]+,/, '') : '';
    const mediaType = TYPES.has(body?.mediaType) ? body.mediaType : 'image/jpeg';
    if (!image) return fail('No photo received.');
    if (image.length > MAX_BASE64) return fail('That photo is too large. Try a smaller one.', 413);
    const categories = Array.isArray(body?.categories)
      ? body.categories.map((c) => String(c).slice(0, 60)).filter(Boolean).slice(0, 40)
      : [];

        const ctrl = new AbortController();
    const timer = setTimeout(() => ctrl.abort(), 55_000);
    let res;
    try {
      for (const modelName of MODELS) {
        res = await fetch(
          `https://generativelanguage.googleapis.com/v1beta/models/${modelName}:generateContent`,
          {
            method: 'POST',
            signal: ctrl.signal,
            headers: {
              'content-type': 'application/json',
              'x-goog-api-key': key,
            },
            body: JSON.stringify({
              systemInstruction: {
                parts: [{ text: SYSTEM }],
              },
              contents: [
                {
                  role: 'user',
                  parts: [
                    {
                      inlineData: {
                        mimeType: mediaType,
                        data: image,
                      },
                    },
                    {
                      text: `Existing menu categories: ${categories.length ? categories.join(', ') : '(none yet)'}.\nRecord every dish on this menu photo.`,
                    },
                  ],
                },
              ],
              generationConfig: {
                maxOutputTokens: 8000,
                temperature: 0.1,
                responseMimeType: 'application/json',
                responseSchema: RESPONSE_SCHEMA,
              },
            }),
          }
        );

        // If the model is temporarily busy (503) or rate-limited (429), try the next fallback model
        if (res.status === 503 || res.status === 429) {
          console.warn(`POST /api/menu-scan ${modelName} busy (${res.status}), trying fallback...`);
          continue;
        }
        break;
      }
    } catch (e) {
      if (e?.name === 'AbortError') return fail('Reading this photo took too long. Try again, or use a smaller photo.', 504);
      throw e;
    } finally {
      clearTimeout(timer);
    }


    if (!res.ok) {
      const detail = await res.text().catch(() => '');
      console.error('POST /api/menu-scan Gemini', res.status, detail.slice(0, 500));
      if (res.status === 400 || res.status === 403) return fail('The Gemini API key is not valid or lacks permission.', 502);
      if (res.status === 429) return fail('Too many requests right now. Wait a moment and try again.', 429);
      return fail('The menu reader is not available right now. Try again in a moment.', 502);
    }

    const data = await res.json();
    const rawText = data?.candidates?.[0]?.content?.parts?.[0]?.text || '{}';
    let parsed;
    try {
      parsed = JSON.parse(rawText);
    } catch {
      console.error('POST /api/menu-scan invalid JSON from Gemini:', rawText.slice(0, 500));
      return fail('Could not read the menu format. Please try again.', 502);
    }

    return NextResponse.json({ items: cleanItems(parsed?.items) }, { headers: NO_STORE });
  } catch (e) {
    console.error('POST /api/menu-scan', e);
    return fail('Could not read the menu. Please try again.', 500);
  }
}
