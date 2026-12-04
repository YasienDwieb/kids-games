// Content Studio rules shared by the page (browser) and the server (Node). Pure: no I/O.
// The checks mirror the app's validators (src/sdk/content/validate.ts,
// src/sdk/moments/validate.ts, src/content/moments/fromJson.ts) so problems show as
// you type; "Run checks" runs the real ones.

export const OCCASION_IDS = ['ramadan', 'eid-al-fitr', 'eid-al-adha'];
export const OCCASION_NAMES = { ramadan: 'Ramadan', 'eid-al-fitr': 'Eid al-Fitr', 'eid-al-adha': 'Eid al-Adha' };
export const MOMENT_TYPES = ['ayah', 'hadith', 'dua', 'howto'];
export const TYPE_NAMES = { ayah: 'Ayah', hadith: 'Hadith', dua: 'Dua', howto: 'How-to' };
export const ID_RE = /^[a-z0-9][a-z0-9-]*$/;
const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;
/** When two windows overlap, Eid wins (same as activeOccasion.ts). */
const PRECEDENCE = ['eid-al-fitr', 'eid-al-adha', 'ramadan'];

// ---------- occasions (mirror of src/sdk/occasion/activeOccasion.ts) ----------

const yearOf = (w) => w.start.slice(0, 4);

export function windowsFor(id, overrides, table) {
  const extra = overrides?.[id] ?? [];
  const replaced = new Set(extra.map(yearOf));
  return [...(table[id] ?? []).filter((w) => !replaced.has(yearOf(w))), ...extra];
}

export function activeOccasion(today, themes, table) {
  if (themes.force === 'none') return null;
  if (themes.force) return themes.force;
  for (const id of PRECEDENCE) {
    if (windowsFor(id, themes.dates, table).some((w) => w.start <= today && today <= w.end)) return id;
  }
  return null;
}

// ---------- catalogue (mirror of visibleGames ordering) ----------

/** Games in Home order: catalogue.order first, then the rest by GameConfig.order. */
export function orderedGames(games, catalogue) {
  const byId = new Map(games.map((g) => [g.id, g]));
  const pinned = catalogue.order.filter((id) => byId.has(id)).map((id) => byId.get(id));
  const rest = games.filter((g) => !catalogue.order.includes(g.id));
  return [...pinned, ...rest];
}

/** Whether a game shows on Home: not hidden, and if it ships dark, turned on. */
export function isShown(game, catalogue) {
  if (catalogue.hidden.includes(game.id)) return false;
  return !game.dark || catalogue.enabled.includes(game.id);
}

// ---------- checks ----------

/** Problems that would make the app drop or clamp part of config.json. */
export function checkConfig(config) {
  const p = [];
  if (config?.schemaVersion !== 1) return ['schemaVersion must be 1'];
  const { catalogue: c, themes: t, moments: m } = config;
  if (!c || !t || !m) return ['config needs catalogue, themes and moments'];
  for (const k of ['order', 'hidden', 'enabled']) if (!Array.isArray(c[k])) p.push(`catalogue.${k} must be a list`);
  if (!(t.force === null || t.force === 'none' || OCCASION_IDS.includes(t.force))) p.push(`themes.force "${t.force}" is not an occasion`);
  for (const [id, windows] of Object.entries(t.dates ?? {})) {
    if (!OCCASION_IDS.includes(id)) p.push(`themes.dates: unknown occasion ${id}`);
    for (const w of windows ?? []) {
      if (!DATE_RE.test(w.start) || !DATE_RE.test(w.end) || w.start > w.end) p.push(`${OCCASION_NAMES[id] ?? id}: ${w.start} to ${w.end} is not a valid window`);
    }
  }
  if (typeof m.enabled !== 'boolean') p.push('moments.enabled must be true or false');
  if (!Number.isInteger(m.every) || m.every < 2) p.push('moments.every must be a whole number, at least 2');
  if (!Number.isInteger(m.maxPerJourney) || m.maxPerJourney < 0 || m.maxPerJourney > 5) p.push('moments.maxPerJourney must be 0 to 5');
  if (!Array.isArray(m.types) || m.types.some((x) => !MOMENT_TYPES.includes(x))) p.push('moments.types has an unknown type');
  return p;
}

const filled = (v) => typeof v === 'string' && v.trim().length > 0;
const both = (b) => filled(b?.en) && filled(b?.ar);

/**
 * { errors, byId }. `errors` block a save (the file would not load); `byId[id]`
 * lists what keeps a moment from shipping: for a draft the to-do list before sign
 * off, for a ready one CI fails until it's fixed. `emoji` is the list of bundled glyphs.
 */
export function checkMoments(doc, { assets, emoji }) {
  const errors = [];
  const byId = {};
  if (doc?.schemaVersion !== 1 || !Array.isArray(doc.moments)) return { errors: ['needs { schemaVersion: 1, moments: [...] }'], byId };
  const glyphs = new Set(emoji);
  const seen = new Set();
  const hasPic = (name) => (name?.startsWith('emoji:') ? glyphs.has(name.slice(6).replace(/️/g, '')) : assets.includes(name));
  for (const m of doc.moments) {
    if (!ID_RE.test(m.id ?? '')) errors.push(`"${m.id}" is not a valid id (lowercase letters, digits, dashes)`);
    else if (seen.has(m.id)) errors.push(`two moments are called "${m.id}"`);
    seen.add(m.id);
    if (!MOMENT_TYPES.includes(m.type)) errors.push(`${m.id}: unknown type "${m.type}"`);
    const p = [];
    if (!hasPic(m.image)) p.push(`picture "${m.image || '(none)'}" not found`);
    if (m.type === 'ayah') {
      if (!assets.includes(m.audio)) p.push(`recitation "${m.audio || '(none)'}" not found`);
      if (!filled(m.textAr)) p.push('Arabic text missing');
      if (!both(m.meaning)) p.push('meaning needs en and ar');
      if (!filled(m.recitation?.permission)) p.push('recitation permission missing');
      if (!Number.isInteger(m.surah) || !Array.isArray(m.ayahs) || m.ayahs.length !== 2) p.push('surah and ayah range missing');
    } else {
      if (!filled(m.source?.book) || !filled(m.source?.number)) p.push('source (book + number) missing');
      if (m.type === 'hadith' && !['sahih', 'hasan'].includes(m.source?.grade)) p.push('grade must be sahih or hasan');
      if ((m.type === 'hadith' || m.type === 'dua') && !both(m.text)) p.push('text needs en and ar');
      if (m.type === 'dua' && !filled(m.textAr)) p.push('Arabic dua missing');
      if (m.type === 'howto') {
        if ((m.steps ?? []).length < 3) p.push('needs at least 3 steps');
        (m.steps ?? []).forEach((s, i) => {
          if (!hasPic(s.image)) p.push(`step ${i + 1}: picture "${s.image || '(none)'}" not found`);
          if (!both(s.text)) p.push(`step ${i + 1}: text needs en and ar`);
        });
      }
    }
    if (!filled(m.reviewedBy) || !filled(m.reviewedOn)) p.push(m.draft ? 'not reviewed yet' : 'marked ready but not reviewed');
    byId[m.id] = p;
  }
  return { errors, byId };
}

/** 'ready' (ships), 'draft' (dev preview only) or 'broken' (marked ready but CI would fail). */
export function momentStatus(m, problems) {
  if (m.draft) return 'draft';
  return problems.length ? 'broken' : 'ready';
}

// ---------- editing ----------

const bi = () => ({ en: '', ar: '' });

/** A new draft moment of `type`, with every field the type needs. */
export function blankMoment(type, id) {
  const base = { id, type, draft: true, image: '', reviewedBy: '', reviewedOn: '', notes: '' };
  switch (type) {
    case 'ayah':
      return { ...base, surah: 1, ayahs: [1, 1], textAr: '', meaning: bi(), audio: '', recitation: { reciter: 'Mahmoud Khalil Al-Husary (Muallim)', origin: 'everyayah.com', permission: '' } };
    case 'hadith':
      return { ...base, text: bi(), source: { book: '', number: '', grade: 'sahih' } };
    case 'dua':
      return { ...base, text: bi(), textAr: '', source: { book: '', number: '' } };
    default:
      return { ...base, topic: 'wudu', source: { book: '', number: '' }, steps: [0, 1, 2].map(() => ({ image: '', text: bi() })) };
  }
}

/** A free id like `dua-2` for a new moment of `type`. */
export function freeId(type, moments) {
  const taken = new Set(moments.map((m) => m.id));
  for (let n = 1; ; n++) if (!taken.has(`${type}-${n}`)) return `${type}-${n}`;
}

/** The lines a moment speaks, in play order: { lang, text, label }. */
export function spokenLines(m) {
  switch (m.type) {
    case 'hadith':
      return [{ lang: 'en', text: m.text?.en, label: 'English' }, { lang: 'ar', text: m.text?.ar, label: 'Arabic' }];
    case 'dua':
      return [
        { lang: 'en', text: m.text?.en, label: 'English meaning' },
        { lang: 'ar', text: m.text?.ar, label: 'Arabic meaning' },
        { lang: 'ar', text: m.textAr, label: 'The dua' },
      ];
    case 'howto':
      return (m.steps ?? []).flatMap((s, i) => [
        { lang: 'en', text: s.text?.en, label: `Step ${i + 1} · English` },
        { lang: 'ar', text: s.text?.ar, label: `Step ${i + 1} · Arabic` },
      ]);
    default:
      return [];
  }
}
