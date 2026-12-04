import { readdirSync } from 'fs';
import { join } from 'path';
import { getEmojiImage } from '@/sdk/assets/emoji/images';
import { validateMoments } from '@/sdk/moments/validate';
import { MOMENT_ASSETS } from '../assets.generated';
import { momentsFromJson, type MomentsDoc } from '../fromJson';
import doc from '../moments.json';

const DOC = doc as MomentsDoc;
const build = (includeDrafts: boolean) => momentsFromJson(DOC, { assets: MOMENT_ASSETS, emoji: getEmojiImage, includeDrafts });

// protects=no unsourced or unreviewed moment is ever bundled; fails_when=a moment not marked draft lacks reviewedBy, reviewedOn, a source, recitation permission, text or a file (the test names it); no_claim=does not check the content itself is correct, only that someone named signed it off
it('every moment that ships is complete, sourced and reviewed', () => {
  const built = build(false);
  expect(built.problems).toEqual([]);
  expect(validateMoments(built.moments).dropped).toEqual([]);
});

// protects=a draft can be previewed in a dev build; fails_when=a draft points at a missing picture/recitation or lacks a language, so it would be skipped in the preview; no_claim=drafts may still lack a source or review (that is what makes them drafts)
it('every draft can be built for the dev preview', () => {
  expect(build(true).problems).toEqual([]);
});

// protects=drafts never reach a release build; fails_when=a draft is built without includeDrafts; no_claim=does not check __DEV__ gating itself (SHOW_DRAFTS in index.ts)
it('drafts are left out unless asked for', () => {
  const drafts = DOC.moments.filter((m) => m.draft).map((m) => m.id);
  const shipped = build(false).moments.map((m) => m.id);
  expect(shipped.filter((id) => drafts.includes(id))).toEqual([]);
});

// protects=moments.json can name any file in assets/ and nothing else; fails_when=a file was added or removed without regenerating assets.generated.ts (npm run content:assets); no_claim=does not check the files play or render
it('assets.generated.ts lists exactly the files in assets/', () => {
  const files = readdirSync(join(__dirname, '..', 'assets')).filter((f) => /\.(png|jpe?g|webp|m4a|mp3)$/.test(f)).sort();
  expect(Object.keys(MOMENT_ASSETS).sort()).toEqual(files);
});
