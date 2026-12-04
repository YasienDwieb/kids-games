import { mkdirSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';

export const CONFIG = {
  schemaVersion: 1,
  revision: '2026-11-28.1',
  catalogue: { order: [], hidden: [], enabled: [] },
  themes: { force: null, dates: {} },
  moments: { enabled: false, every: 4, maxPerJourney: 2, types: ['ayah', 'hadith', 'dua', 'howto'] },
};

export const dua = (over = {}) => ({
  id: 'dua-eating', type: 'dua', draft: true, image: 'emoji:🍎',
  text: { en: 'Before we eat', ar: 'قبل الأكل' }, textAr: 'بسم الله',
  source: { book: 'Abu Dawud', number: '3767' }, reviewedBy: '', reviewedOn: '', ...over,
});

const write = (root, rel, text) => {
  mkdirSync(dirname(join(root, rel)), { recursive: true });
  writeFileSync(join(root, rel), text);
};

/** A throwaway repo root with just what the Content Studio reads. */
export function makeRoot({ moments = [dua()] } = {}) {
  const root = mkdtempSync(join(tmpdir(), 'content-studio-'));
  write(root, 'src/content/config.json', `${JSON.stringify(CONFIG, null, 2)}\n`);
  write(root, 'src/content/moments/moments.json', `${JSON.stringify({ schemaVersion: 1, moments }, null, 2)}\n`);
  mkdirSync(join(root, 'src/content/moments/assets'), { recursive: true });
  write(root, 'src/games/numbers-land/config.ts', "registerGame({\n  id: 'numbers-land',\n  name: 'Numbers Land',\n  icon: '🔢',\n  order: 110,\n});\n");
  write(root, 'src/games/secret/config.ts', "registerGame({\n  id: 'secret',\n  name: 'Secret',\n  icon: '🤫',\n  order: 5,\n  dark: true,\n});\n");
  write(root, 'src/games/_template/config.ts', "registerGame({\n  id: 'template',\n});\n");
  write(root, 'src/sdk/assets/emoji/images.ts', 'export const EMOJI_IMAGES = {\n  "🍎": require("./png/1F34E.png"),\n};\n');
  write(root, 'src/sdk/assets/emoji/png/1F34E.png', 'png');
  write(
    root,
    'src/sdk/occasion/dates.generated.ts',
    [
      'export const OCCASION_TABLE = {',
      '  ramadan: [',
      "    { start: '2027-02-08', end: '2027-03-08' }, // 1448 AH",
      '  ],',
      "  'eid-al-fitr': [",
      "    { start: '2027-03-09', end: '2027-03-11' }, // 1448 AH",
      '  ],',
      "  'eid-al-adha': [",
      "    { start: '2027-05-15', end: '2027-05-19' }, // 1448 AH",
      '  ],',
      '};',
    ].join('\n'),
  );
  return root;
}

export const readJson = (root, rel) => JSON.parse(readFileSync(join(root, rel), 'utf8'));
export const readText = (root, rel) => readFileSync(join(root, rel), 'utf8');
