import type { ImageSourcePropType } from 'react-native';
import type { MomentType } from '@/sdk/content/types';

/**
 * Uploaded recordings of one line, per UI language (bundled modules, from
 * `src/content/moments/assets/`). A signed-off moment has every one; only a
 * draft in a dev build may lack them, and then falls back to the device voice.
 */
export type Voice = Partial<Record<'en' | 'ar', number>>;

/** Who checked a moment and when. Both required: unreviewed content never shows. */
export type Reviewed = { reviewedBy: string; reviewedOn: string };

/** A book and its hadith/dua number, e.g. { book: 'Sahih al-Bukhari', number: '6018' }. */
export type Source = { book: string; number: string };

type Base = Reviewed & {
  /** Stable id, e.g. 'ayah-ikhlas'. */
  id: string;
  /** Bundled illustration: a file under `src/content/moments/assets/` or a bundled emoji. */
  image: ImageSourcePropType;
};

export type AyahMoment = Base & {
  type: 'ayah';
  surah: number;
  ayahs: [number, number];
  /** The ayahs in Uthmani script, shown as-is in both languages. */
  textAr: string;
  /** i18n key (namespace `moments`) for the meaning, voiced in the UI language. */
  meaningKey: string;
  /** Bundled recitation (a file under `src/content/moments/assets/`). */
  audio: number;
  recitation: {
    reciter: string;
    origin: string;
    /** The basis for redistributing the file in the app. Required. */
    permission: string;
  };
};

export type HadithMoment = Base & {
  type: 'hadith';
  /** i18n key (namespace `moments`), voiced in the UI language. */
  textKey: string;
  /** The text's recordings. */
  voice: Voice;
  source: Source & { grade: 'sahih' | 'hasan' };
};

export type DuaMoment = Base & {
  type: 'dua';
  /** i18n key (namespace `moments`) for the meaning, voiced in the UI language. */
  textKey: string;
  /** The meaning's recordings. */
  voice: Voice;
  /** The dua in Arabic, voiced in Arabic after the meaning. */
  textAr: string;
  /** The recording of `textAr`. */
  voiceAr?: number;
  source: Source;
};

export type HowToStep = {
  image: ImageSourcePropType;
  /** i18n key (namespace `moments`) for the step, voiced as the prompt. */
  phraseKey: string;
  /** The prompt's recordings. */
  voice: Voice;
};

export type HowToMoment = Base & {
  type: 'howto';
  topic: 'wudu' | 'salah';
  source: Source;
  /** The whole sequence, in order. Split into units of 3–4 steps by the adapter. */
  steps: HowToStep[];
};

export type Moment = AyahMoment | HadithMoment | DuaMoment | HowToMoment;

export type { MomentType };
