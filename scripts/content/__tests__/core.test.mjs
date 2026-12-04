import assert from 'node:assert/strict';
import { writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { test } from 'node:test';
import { assetMapSource, nextRevision, paths, readDoc, readEmoji, readGames, readOccasionTable, saveAsset, saveDoc } from '../core.mjs';
import { activeOccasion, blankMoment, checkConfig, checkMoments, momentStatus, orderedGames } from '../studio/model.mjs';
import { CONFIG, dua, makeRoot, readText } from './fixtures.mjs';

// protects=the studio reads games, emoji and the date table from the app's own source; fails_when=a parser misses a field or picks up the template; no_claim=does not run the app's registry
test('reads games (skipping _template), bundled emoji and the occasion table', () => {
  const root = makeRoot();
  assert.deepEqual(readGames({ root }).map((g) => [g.id, g.order, g.dark]), [['secret', 5, true], ['numbers-land', 110, false]]);
  assert.deepEqual(readEmoji({ root }), { '🍎': 'png/1F34E.png' });
  assert.deepEqual(readOccasionTable({ root })['eid-al-adha'], [{ start: '2027-05-15', end: '2027-05-19', ah: 1448 }]);
});

// protects=a save never overwrites a change made on disk since the page loaded; fails_when=a stale baseHash still writes; no_claim=none beyond protects
test('saveDoc refuses a stale base and writes a fresh one', () => {
  const root = makeRoot();
  const file = paths(root).config;
  const { doc, hash } = readDoc(file);
  writeFileSync(file, JSON.stringify({ ...doc, revision: 'edited elsewhere' }));
  assert.throws(() => saveDoc(file, doc, hash), (e) => e.code === 'CONFLICT');
  const fresh = readDoc(file);
  const next = saveDoc(file, { ...fresh.doc, revision: 'mine' }, fresh.hash);
  assert.equal(readDoc(file).hash, next);
  assert.equal(readDoc(file).doc.revision, 'mine');
});

// protects=each config save gets a new revision (the phase 2 cache key); fails_when=two saves share a revision; no_claim=none beyond protects
test('nextRevision counts within a day and restarts on a new day', () => {
  assert.equal(nextRevision('2026-12-04.1', '2026-12-04'), '2026-12-04.2');
  assert.equal(nextRevision('2026-11-28.3', '2026-12-04'), '2026-12-04.1');
  assert.equal(nextRevision('safe-default', '2026-12-04'), '2026-12-04.1');
});

// protects=uploads land only in assets/ under safe names and the map follows; fails_when=a path or odd name is accepted, or the map is not refreshed; no_claim=none beyond protects
test('saveAsset checks the name and refreshes the asset map', () => {
  const root = makeRoot();
  assert.throws(() => saveAsset({ root }, '../evil.png', 'AA=='));
  assert.throws(() => saveAsset({ root }, 'Pic.PNG', 'AA=='));
  saveAsset({ root }, 'ikhlas.png', Buffer.from('png').toString('base64'));
  assert.match(readText(root, 'src/content/moments/assets.generated.ts'), /'ikhlas\.png': require\('\.\/assets\/ikhlas\.png'\)/);
  assert.equal(assetMapSource([]).includes('= {};'), true);
});

// protects=the page flags what the app would drop or clamp; fails_when=a bad cadence, force or date window passes; no_claim=mirrors validate.ts, which jest checks for real
test('checkConfig catches what the app would drop or clamp', () => {
  assert.deepEqual(checkConfig(CONFIG), []);
  const bad = { ...CONFIG, themes: { force: 'xmas', dates: { ramadan: [{ start: '2027-03-01', end: '2027-02-01' }] } }, moments: { ...CONFIG.moments, every: 1, maxPerJourney: 21 } };
  assert.equal(checkConfig(bad).length, 4);
  assert.deepEqual(checkConfig({ ...CONFIG, moments: { ...CONFIG.moments, maxPerJourney: null } }), []);
});

// protects=a draft lists what it still needs, a ready moment that is incomplete shows as broken, and bad ids block a save; fails_when=any of those is missed; no_claim=mirrors fromJson/validate, which jest checks for real
test('checkMoments: to-do list for drafts, broken for ready, errors for ids', () => {
  const opts = { assets: [], emoji: ['🍎'] };
  const draft = checkMoments({ schemaVersion: 1, moments: [dua()] }, opts);
  assert.deepEqual(draft.byId['dua-eating'], [
    'no recording for English meaning', 'no recording for Arabic meaning', 'no recording for The dua', 'not reviewed yet',
  ]);
  const ready = dua({ draft: false, image: 'missing.png' });
  const r = checkMoments({ schemaVersion: 1, moments: [ready] }, opts);
  assert.equal(momentStatus(ready, r.byId['dua-eating']), 'broken');
  const recorded = { voice: { en: 'eat-en.m4a', ar: 'eat-ar.m4a' }, voiceAr: 'bismillah.m4a' };
  const withFiles = { ...opts, assets: ['eat-en.m4a', 'eat-ar.m4a', 'bismillah.m4a'] };
  const signed = dua({ ...recorded, draft: false, reviewedBy: 'A Reviewer', reviewedOn: '2027-01-10' });
  assert.equal(momentStatus(signed, checkMoments({ schemaVersion: 1, moments: [signed] }, withFiles).byId['dua-eating']), 'ready');
  // A recording named but not uploaded is still missing.
  assert.deepEqual(checkMoments({ schemaVersion: 1, moments: [signed] }, opts).byId['dua-eating'], [
    'recording "eat-en.m4a" for English meaning not found', 'recording "eat-ar.m4a" for Arabic meaning not found',
    'recording "bismillah.m4a" for The dua not found',
  ]);
  assert.equal(checkMoments({ schemaVersion: 1, moments: [dua(), dua(), dua({ id: 'Bad Id' })] }, opts).errors.length, 2);
  for (const type of ['ayah', 'hadith', 'dua', 'howto']) {
    assert.equal(checkMoments({ schemaVersion: 1, moments: [blankMoment(type, `${type}-1`)] }, opts).errors.length, 0);
  }
});

// protects=the page's "what the app shows" matches the app; fails_when=force, overrides or Eid precedence differ from activeOccasion.ts; no_claim=mirror only, activeOccasion.test.ts covers the app
test('activeOccasion mirror: force, override by year, Eid wins', () => {
  const table = { ramadan: [{ start: '2027-02-08', end: '2027-03-09' }], 'eid-al-fitr': [{ start: '2027-03-09', end: '2027-03-11' }], 'eid-al-adha': [] };
  assert.equal(activeOccasion('2027-03-09', { force: null, dates: {} }, table), 'eid-al-fitr');
  assert.equal(activeOccasion('2027-03-09', { force: 'none', dates: {} }, table), null);
  assert.equal(activeOccasion('2026-12-04', { force: 'eid-al-adha', dates: {} }, table), 'eid-al-adha');
  assert.equal(activeOccasion('2027-03-12', { force: null, dates: { 'eid-al-fitr': [{ start: '2027-03-10', end: '2027-03-12' }] } }, table), 'eid-al-fitr');
});

test('orderedGames puts placed games first, the rest by order', () => {
  const games = [{ id: 'a' }, { id: 'b' }, { id: 'c' }];
  assert.deepEqual(orderedGames(games, { order: ['c', 'gone'] }).map((g) => g.id), ['c', 'a', 'b']);
});
