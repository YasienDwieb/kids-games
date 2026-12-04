import assert from 'node:assert/strict';
import { request } from 'node:http';
import { after, test } from 'node:test';
import { createStudioServer } from '../studio.mjs';
import { CONFIG, dua, makeRoot, readJson } from './fixtures.mjs';

const servers = [];
after(() => servers.forEach((s) => s.close()));

async function studio(options = {}) {
  const root = makeRoot();
  const server = createStudioServer({ root, today: () => '2026-12-04', checks: async () => ({ ok: true, output: 'fake' }), ...options });
  servers.push(server);
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  return { root, url: `http://127.0.0.1:${server.address().port}` };
}
const post = (url, body) => fetch(url, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });

// protects=the page gets everything it edits plus hashes to save against; fails_when=a part is missing; no_claim=none beyond protects
test('state carries config, moments, games, table and problems', async () => {
  const { url } = await studio();
  const s = await (await fetch(`${url}/api/state`)).json();
  assert.equal(s.config.revision, CONFIG.revision);
  assert.equal(s.moments.moments[0].id, 'dua-eating');
  assert.ok(s.momentProblems.byId['dua-eating'].includes('not reviewed yet'));
  assert.ok(s.momentProblems.byId['dua-eating'].includes('no recording for The dua'));
  assert.equal(s.games.length, 2);
  assert.equal(s.occasionTable.ramadan[0].ah, 1448);
  assert.equal(typeof s.configHash, 'string');
});

// protects=saving config bumps the revision and refuses invalid or stale input; fails_when=a bad config is written or a conflict is ignored; no_claim=none beyond protects
test('config save: revision bump, validation, conflict', async () => {
  const { url, root } = await studio();
  const s = await (await fetch(`${url}/api/state`)).json();
  const forced = { ...s.config, themes: { force: 'eid-al-fitr', dates: {} } };
  assert.equal((await post(`${url}/api/config`, { config: { ...forced, moments: { ...forced.moments, every: 1 } }, baseHash: s.configHash })).status, 400);
  const ok = await post(`${url}/api/config`, { config: forced, baseHash: s.configHash });
  assert.equal(ok.status, 200);
  const disk = readJson(root, 'src/content/config.json');
  assert.equal(disk.themes.force, 'eid-al-fitr');
  assert.equal(disk.revision, '2026-12-04.1');
  assert.equal((await post(`${url}/api/config`, { config: forced, baseHash: s.configHash })).status, 409);
});

// protects=moments save writes the file but never one the app could not load; fails_when=duplicate ids are written; no_claim=none beyond protects
test('moments save rejects duplicate ids', async () => {
  const { url, root } = await studio();
  const s = await (await fetch(`${url}/api/state`)).json();
  const bad = { schemaVersion: 1, moments: [dua(), dua()] };
  assert.equal((await post(`${url}/api/moments`, { moments: bad, baseHash: s.momentsHash })).status, 400);
  const good = { schemaVersion: 1, moments: [dua({ notes: 'checked text' })] };
  assert.equal((await post(`${url}/api/moments`, { moments: good, baseHash: s.momentsHash })).status, 200);
  assert.equal(readJson(root, 'src/content/moments/moments.json').moments[0].notes, 'checked text');
});

// protects=only the studio's own page can change content; fails_when=another origin, host or a text/plain POST gets through; no_claim=none beyond protects
test('refuses other origins, hosts and non-JSON posts', async () => {
  const { url } = await studio();
  const port = new URL(url).port;
  const raw = (headers, method = 'GET', path = '/api/state') =>
    new Promise((resolve) => {
      const req = request({ host: '127.0.0.1', port, path, method, headers }, (res) => resolve(res.statusCode));
      req.end(method === 'POST' ? '{}' : undefined);
    });
  assert.equal(await raw({ Origin: 'http://evil.test' }), 403);
  assert.equal(await raw({ Host: 'evil.test' }), 403);
  assert.equal(await raw({ 'Content-Type': 'text/plain' }, 'POST', '/api/config'), 403);
});

// protects=uploads and asset reads stay inside assets/; fails_when=a traversal name is served or saved; no_claim=none beyond protects
test('uploads and serves only safe asset names', async () => {
  const { url } = await studio();
  assert.equal((await post(`${url}/api/upload`, { name: '../../x.png', data: 'AA==' })).status, 400);
  const up = await (await post(`${url}/api/upload`, { name: 'pic.png', data: Buffer.from('png').toString('base64') })).json();
  assert.deepEqual(up.assets, ['pic.png']);
  assert.equal((await fetch(`${url}/asset/pic.png`)).status, 200);
  assert.equal((await fetch(`${url}/asset/..%2Fmoments.json`)).status, 404);
  assert.equal((await fetch(`${url}/emoji/${encodeURIComponent('🍎')}`)).status, 200);
});

test('checks run in the background and report', async () => {
  const { url } = await studio();
  assert.equal((await post(`${url}/api/check`, {})).status, 202);
  await new Promise((r) => setTimeout(r, 20));
  const c = await (await fetch(`${url}/api/check`)).json();
  assert.deepEqual([c.running, c.ok, c.output], [false, true, 'fake']);
});
