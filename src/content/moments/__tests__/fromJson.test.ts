import { momentsFromJson, type MomentDoc, type MomentsDoc } from '../fromJson';

const reviewed = { reviewedBy: 'Sheikh Test', reviewedOn: '2027-01-10' };
const dua: MomentDoc = {
  ...reviewed, id: 'dua-eating', type: 'dua', image: 'eat.png',
  text: { en: 'Before we eat', ar: 'قبل الأكل' }, voice: { en: 'eat-en.m4a', ar: 'eat-ar.m4a' },
  textAr: 'بسم الله', voiceAr: 'bismillah.m4a', source: { book: 'Abu Dawud', number: '3767' },
};
const howto: MomentDoc = {
  ...reviewed, id: 'wudu', type: 'howto', topic: 'wudu', image: 'emoji:✋', source: { book: 'Bukhari', number: '159' },
  steps: [1, 2, 3].map((n) => ({ image: 'emoji:✋', text: { en: `step ${n}`, ar: `خطوة ${n}` }, voice: { en: 'eat-en.m4a', ar: 'eat-ar.m4a' } })),
};
const ayah: MomentDoc = {
  ...reviewed, id: 'ayah-ikhlas', type: 'ayah', image: 'eat.png', surah: 112, ayahs: [1, 4], textAr: 'قل هو الله أحد',
  meaning: { en: 'Say: He is Allah, One', ar: 'قل هو الله أحد' }, audio: '112.m4a',
  recitation: { reciter: 'R', origin: 'O', permission: 'licence' },
};
const r = { assets: { 'eat.png': 11, '112.m4a': 12, 'eat-en.m4a': 13, 'eat-ar.m4a': 14, 'bismillah.m4a': 15 }, emoji: (g: string) => (g === '✋' ? 21 : undefined), includeDrafts: false };
const docOf = (...moments: MomentDoc[]): MomentsDoc => ({ schemaVersion: 1, moments });

describe('momentsFromJson', () => {
  // protects=inline text becomes the moments namespace the views speak through t(); fails_when=keys or values do not line up with textKey/phraseKey/meaningKey; no_claim=none beyond protects
  it('builds moments with translation keys for every line', () => {
    const out = momentsFromJson(docOf(dua, howto, ayah), r);
    expect(out.problems).toEqual([]);
    expect(out.moments.map((m) => m.id)).toEqual(['dua-eating', 'wudu', 'ayah-ikhlas']);
    const [d, h, a] = out.moments;
    expect(d.type === 'dua' && [d.textKey, d.image, d.voice, d.voiceAr]).toEqual(['dua-eating.text', 11, { en: 13, ar: 14 }, 15]);
    expect(h.type === 'howto' && h.steps[0].voice).toEqual({ en: 13, ar: 14 });
    expect(h.type === 'howto' && h.steps.map((s) => s.phraseKey)).toEqual(['wudu.step1', 'wudu.step2', 'wudu.step3']);
    expect(a.type === 'ayah' && [a.meaningKey, a.audio]).toEqual(['ayah-ikhlas.meaning', 12]);
    expect(out.translations.en).toEqual({
      'dua-eating': { text: 'Before we eat' },
      wudu: { step1: 'step 1', step2: 'step 2', step3: 'step 3' },
      'ayah-ikhlas': { meaning: 'Say: He is Allah, One' },
    });
    expect((out.translations.ar as Record<string, Record<string, string>>)['dua-eating'].text).toBe('قبل الأكل');
  });

  // protects=a broken entry is skipped and named, never crashes the app; fails_when=a missing file or language builds anyway or throws; no_claim=none beyond protects
  it('skips entries with a missing file or language and names them', () => {
    const out = momentsFromJson(
      docOf({ ...dua, image: 'nope.png' }, { ...ayah, audio: 'nope.m4a' }, { ...dua, id: 'half', text: { en: 'x', ar: '' } }),
      r,
    );
    expect(out.moments).toEqual([]);
    expect(out.problems).toEqual([
      'dua-eating: no picture "nope.png" (not in assets/ or the bundled emoji)',
      'ayah-ikhlas: no recitation file "nope.m4a" in assets/',
      'half: text needs en and ar',
    ]);
  });

  // protects=drafts stay out of a release and get a placeholder reviewer only in the dev preview; fails_when=a draft is built without includeDrafts or fails validation with it; no_claim=none beyond protects
  it('builds drafts only when asked, with a placeholder reviewer', () => {
    const draft: MomentDoc = { ...dua, draft: true, reviewedBy: '', reviewedOn: '' };
    expect(momentsFromJson(docOf(draft), r).moments).toEqual([]);
    const preview = momentsFromJson(docOf(draft), { ...r, includeDrafts: true }).moments[0];
    expect([preview.reviewedBy, preview.reviewedOn]).toEqual(['(draft)', '(draft)']);
  });

  // protects=a malformed file falls back to no moments; fails_when=it throws; no_claim=none beyond protects
  it('rejects a document without schemaVersion 1', () => {
    expect(momentsFromJson({ moments: [] }, r).problems).toHaveLength(1);
    expect(momentsFromJson(null, r).moments).toEqual([]);
  });
});

// protects=no synthetic voice ships for moments: a signed-off moment without a recording for every line is skipped and named; fails_when=a reviewed moment builds with a line unrecorded, or a draft without recordings is refused; no_claim=does not play audio (views.test.tsx)
it('needs a recording for every line of a signed-off moment, not of a draft', () => {
  const out = momentsFromJson(
    docOf(
      { ...dua, voice: { en: 'eat-en.m4a' }, voiceAr: 'missing.m4a' },
      { ...howto, steps: howto.type === 'howto' ? howto.steps.map((s, i) => (i === 1 ? { ...s, voice: undefined } : s)) : [] },
    ),
    r,
  );
  expect(out.moments).toEqual([]);
  expect(out.problems).toEqual([
    'dua-eating: no recording for the meaning (ar), the dua',
    'wudu: no recording for step 2 (en), step 2 (ar)',
  ]);

  const draft = momentsFromJson(docOf({ ...dua, draft: true, voice: undefined, voiceAr: undefined }), { ...r, includeDrafts: true });
  expect(draft.problems).toEqual([]);
  const [d] = draft.moments;
  expect(d.type === 'dua' && [d.voice, d.voiceAr]).toEqual([{ en: undefined, ar: undefined }, undefined]);
});
