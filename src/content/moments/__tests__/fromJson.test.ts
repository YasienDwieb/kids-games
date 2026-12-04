import { momentsFromJson, momentVoiceLines, type MomentDoc, type MomentsDoc } from '../fromJson';

const reviewed = { reviewedBy: 'Sheikh Test', reviewedOn: '2027-01-10' };
const dua: MomentDoc = {
  ...reviewed, id: 'dua-eating', type: 'dua', image: 'eat.png',
  text: { en: 'Before we eat', ar: 'قبل الأكل' }, textAr: 'بسم الله', source: { book: 'Abu Dawud', number: '3767' },
};
const howto: MomentDoc = {
  ...reviewed, id: 'wudu', type: 'howto', topic: 'wudu', image: 'emoji:✋', source: { book: 'Bukhari', number: '159' },
  steps: [1, 2, 3].map((n) => ({ image: 'emoji:✋', text: { en: `step ${n}`, ar: `خطوة ${n}` } })),
};
const ayah: MomentDoc = {
  ...reviewed, id: 'ayah-ikhlas', type: 'ayah', image: 'eat.png', surah: 112, ayahs: [1, 4], textAr: 'قل هو الله أحد',
  meaning: { en: 'Say: He is Allah, One', ar: 'قل هو الله أحد' }, audio: '112.m4a',
  recitation: { reciter: 'R', origin: 'O', permission: 'licence' },
};
const r = { assets: { 'eat.png': 11, '112.m4a': 12 }, emoji: (g: string) => (g === '✋' ? 21 : undefined), includeDrafts: false };
const docOf = (...moments: MomentDoc[]): MomentsDoc => ({ schemaVersion: 1, moments });

describe('momentsFromJson', () => {
  // protects=inline text becomes the moments namespace the views speak through t(); fails_when=keys or values do not line up with textKey/phraseKey/meaningKey; no_claim=none beyond protects
  it('builds moments with translation keys for every line', () => {
    const out = momentsFromJson(docOf(dua, howto, ayah), r);
    expect(out.problems).toEqual([]);
    expect(out.moments.map((m) => m.id)).toEqual(['dua-eating', 'wudu', 'ayah-ikhlas']);
    const [d, h, a] = out.moments;
    expect(d.type === 'dua' && [d.textKey, d.image]).toEqual(['dua-eating.text', 11]);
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

// protects=only content that ships needs bundled voice clips, and every line it speaks is listed; fails_when=a draft's lines enter the catalogue or a dua's Arabic is left out; no_claim=does not check the clips exist (voiceClips.test.ts)
it('momentVoiceLines lists what reviewed moments say, skipping drafts', () => {
  const lines = momentVoiceLines(docOf(dua, { ...dua, id: 'd2', draft: true, text: { en: 'draft', ar: 'مسودة' } }, ayah));
  expect(lines.map((l) => `${l.lang}:${l.text}`)).toEqual(['en:Before we eat', 'ar:قبل الأكل', 'ar:بسم الله']);
});
