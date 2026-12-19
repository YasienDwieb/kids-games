import type { ImageSourcePropType } from 'react-native';
import type { HowToStep, Moment, Source, Voice } from '@/sdk/moments/types';

/**
 * The editable form of journey moments (`moments.json`), written by the Content
 * Studio (`npm run content:studio`). Text sits inline in both languages and
 * files are named, so the studio can edit it as plain JSON; `momentsFromJson`
 * turns it into the app's `Moment` objects plus the `moments` translations.
 */
export type Bilingual = { en: string; ar: string };
/** File names in ./assets of a line's recordings, per language. */
export type VoiceFiles = { en?: string; ar?: string };

type DocBase = {
  id: string;
  /** Work in progress: never bundled as content, shown only in a dev build with EXPO_PUBLIC_MOMENTS_DRAFTS=1. */
  draft?: boolean;
  /** A file in ./assets (e.g. 'ikhlas.png') or a bundled emoji ('emoji:🌙'), the stand-in for drafts. */
  image: string;
  reviewedBy: string;
  reviewedOn: string;
  /** Free notes for the reviewer; never shown in the app. */
  notes?: string;
};

export type MomentDoc =
  | (DocBase & {
      type: 'ayah';
      surah: number;
      ayahs: [number, number];
      textAr: string;
      meaning: Bilingual;
      audio: string;
      recitation: { reciter: string; origin: string; permission: string };
    })
  | (DocBase & { type: 'hadith'; text: Bilingual; voice?: VoiceFiles; source: Source & { grade: 'sahih' | 'hasan' } })
  | (DocBase & { type: 'dua'; text: Bilingual; voice?: VoiceFiles; textAr: string; voiceAr?: string; source: Source })
  | (DocBase & {
      type: 'howto';
      topic: 'wudu' | 'salah';
      source: Source;
      steps: { image: string; text: Bilingual; voice?: VoiceFiles }[];
    });

export type MomentsDoc = { schemaVersion: 1; moments: MomentDoc[] };

type Tree = { [key: string]: string | Tree };

export type MomentsFromJson = {
  moments: Moment[];
  /** The `moments` namespace for `registerTranslations`. */
  translations: { en: Tree; ar: Tree };
  /** `<id>: <why>` for every entry that could not be built (bad shape, missing file). */
  problems: string[];
};

export type Resolvers = {
  /** File name in ./assets → bundled module. */
  assets: Readonly<Record<string, number>>;
  /** Glyph → bundled emoji image. */
  emoji: (glyph: string) => ImageSourcePropType | undefined;
  /** Build drafts too (dev preview). They get a placeholder reviewer so the shared validator lets them through. */
  includeDrafts: boolean;
};

const filled = (v: unknown): v is string => typeof v === 'string' && v.trim().length > 0;
const bilingual = (v: unknown): v is Bilingual => !!v && filled((v as Bilingual).en) && filled((v as Bilingual).ar);

/** Translation keys a moment's lines live under (namespace `moments`). */
export const momentKeys = {
  text: (id: string) => `${id}.text`,
  meaning: (id: string) => `${id}.meaning`,
  step: (id: string, i: number) => `${id}.step${i + 1}`,
};

/**
 * Builds the app's moments from the JSON document. Never throws: a bad entry is
 * skipped and named in `problems`. A signed-off moment needs an uploaded
 * recording for every line it says (the app never ships a synthetic voice for
 * moments); a draft may lack them and gets the device voice in a dev build.
 */
export function momentsFromJson(doc: unknown, r: Resolvers): MomentsFromJson {
  const out: MomentsFromJson = { moments: [], translations: { en: {}, ar: {} }, problems: [] };
  const list = (doc as MomentsDoc | null)?.moments;
  if ((doc as MomentsDoc | null)?.schemaVersion !== 1 || !Array.isArray(list)) {
    out.problems.push('moments.json: needs { schemaVersion: 1, moments: [...] }');
    return out;
  }

  for (const d of list) {
    const id = filled(d?.id) ? d.id : '(no id)';
    if (d?.draft && !r.includeDrafts) continue;
    const fail = (why: string) => out.problems.push(`${id}: ${why}`);

    const image = (name: string): ImageSourcePropType | null => {
      if (name?.startsWith('emoji:')) return r.emoji(name.slice('emoji:'.length)) ?? null;
      return r.assets[name] ?? null;
    };
    const lines: Record<string, Bilingual> = {};
    const reviewed = d.draft
      ? { reviewedBy: d.reviewedBy || '(draft)', reviewedOn: d.reviewedOn || '(draft)' }
      : { reviewedBy: d.reviewedBy, reviewedOn: d.reviewedOn };

    const img = image(d.image);
    if (!img) {
      fail(`no picture "${d.image}" (not in assets/ or the bundled emoji)`);
      continue;
    }
    const base = { id, image: img, ...reviewed };
    const unrecorded: string[] = [];
    const recording = (name: string | undefined, label: string): number | undefined => {
      const mod = filled(name) ? r.assets[name] : undefined;
      if (mod === undefined) unrecorded.push(label);
      return mod;
    };
    const voice = (v: VoiceFiles | undefined, label: string): Voice => ({
      en: recording(v?.en, `${label} (en)`),
      ar: recording(v?.ar, `${label} (ar)`),
    });
    let moment: Moment;
    switch (d.type) {
      case 'ayah': {
        const audio = r.assets[d.audio];
        if (!audio) {
          fail(`no recitation file "${d.audio}" in assets/`);
          continue;
        }
        if (!bilingual(d.meaning)) {
          fail('meaning needs en and ar');
          continue;
        }
        lines[momentKeys.meaning(id)] = d.meaning;
        moment = {
          ...base, type: 'ayah', surah: d.surah, ayahs: d.ayahs, textAr: d.textAr,
          meaningKey: momentKeys.meaning(id), audio, recitation: d.recitation,
        };
        break;
      }
      case 'hadith':
      case 'dua': {
        if (!bilingual(d.text)) {
          fail('text needs en and ar');
          continue;
        }
        lines[momentKeys.text(id)] = d.text;
        moment =
          d.type === 'hadith'
            ? { ...base, type: 'hadith', textKey: momentKeys.text(id), voice: voice(d.voice, 'the text'), source: d.source }
            : {
                ...base, type: 'dua', textKey: momentKeys.text(id), voice: voice(d.voice, 'the meaning'),
                textAr: d.textAr, voiceAr: recording(d.voiceAr, 'the dua'), source: d.source,
              };
        break;
      }
      case 'howto': {
        const steps: HowToStep[] = [];
        const bad = (d.steps ?? []).findIndex((s, i) => {
          const stepImg = image(s.image);
          if (!stepImg || !bilingual(s.text)) return true;
          lines[momentKeys.step(id, i)] = s.text;
          steps.push({ image: stepImg, phraseKey: momentKeys.step(id, i), voice: voice(s.voice, `step ${i + 1}`) });
          return false;
        });
        if (bad >= 0) {
          fail(`step ${bad + 1} needs a picture that exists and text in en and ar`);
          continue;
        }
        moment = { ...base, type: 'howto', topic: d.topic, source: d.source, steps };
        break;
      }
      default:
        fail(`unknown type "${(d as { type?: string }).type}"`);
        continue;
    }
    if (!d.draft && unrecorded.length > 0) {
      fail(`no recording for ${unrecorded.join(', ')}`);
      continue;
    }
    out.moments.push(moment);
    for (const [key, text] of Object.entries(lines)) {
      setPath(out.translations.en, key, text.en);
      setPath(out.translations.ar, key, text.ar);
    }
  }
  return out;
}

function setPath(tree: Tree, key: string, value: string) {
  const [head, ...rest] = key.split('.');
  if (!rest.length) {
    tree[head] = value;
    return;
  }
  const child = (tree[head] as Tree | undefined) ?? {};
  tree[head] = child;
  setPath(child, rest.join('.'), value);
}

