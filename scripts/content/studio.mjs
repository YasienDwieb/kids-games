// Content Studio: a local page to edit src/content/config.json (catalogue, occasion
// themes, moment cadence) and src/content/moments/moments.json (journey moments:
// write, preview, sign off). A dev app reloads with the change; no build needed.
// See docs/CONTENT.md.
//
//   npm run content:studio
import { spawn } from 'node:child_process';
import { createReadStream, existsSync } from 'node:fs';
import { createServer } from 'node:http';
import { dirname, extname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { clipKey, slug } from '../voice/core.mjs';
import {
  ASSET_RE, assetFiles, checkConfig, checkMoments, nextRevision, paths, readDoc, readEmoji, readGames,
  readOccasionTable, saveAsset, saveDoc, writeAssetMap,
} from './core.mjs';

const HERE = dirname(fileURLToPath(import.meta.url));
const ROOT = join(HERE, '..', '..');
const LISTEN_HOST = '127.0.0.1';
const PORT = 4327;
const PAGE_FILES = {
  '/': ['index.html', 'text/html; charset=utf-8'],
  '/model.mjs': ['model.mjs', 'text/javascript; charset=utf-8'],
};
const TYPES = { '.png': 'image/png', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.webp': 'image/webp', '.m4a': 'audio/mp4', '.mp3': 'audio/mpeg' };
const SMALL_BODY = 256 * 1024;
const UPLOAD_BODY = 24 * 1024 * 1024;
const CHECK_TESTS = ['src/content', 'src/sdk/content', 'src/sdk/moments', 'src/sdk/occasion'];

function send(res, code, body) {
  res.writeHead(code, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' });
  res.end(JSON.stringify(body));
}

function sendFile(res, file, type) {
  if (!existsSync(file)) return send(res, 404, { error: 'not found' });
  createReadStream(file)
    .on('open', function () {
      res.writeHead(200, { 'Content-Type': type, 'Cache-Control': 'no-store' });
      this.pipe(res);
    })
    .on('error', () => (res.headersSent ? res.destroy() : send(res, 404, { error: 'not found' })));
}

/**
 * Only the studio's own page may talk to it: another web page could otherwise POST
 * here (a "simple" text/plain request needs no preflight) and rewrite content, or
 * read it through DNS rebinding.
 */
export function isOwnPage(req, port) {
  const host = req.headers.host ?? '';
  if (host !== `127.0.0.1:${port}` && host !== `localhost:${port}`) return false;
  const origin = req.headers.origin;
  if (origin && origin !== `http://${host}`) return false;
  return req.method !== 'POST' || (req.headers['content-type'] ?? '').startsWith('application/json');
}

function readBody(req, limit) {
  return new Promise((resolve, reject) => {
    const chunks = [];
    let size = 0;
    req.on('data', (c) => {
      size += c.length;
      if (size > limit) {
        req.destroy();
        reject(new Error('body too large'));
      } else chunks.push(c);
    });
    req.on('end', () => {
      try {
        const text = Buffer.concat(chunks).toString('utf8');
        resolve(text ? JSON.parse(text) : {});
      } catch {
        reject(new Error('invalid JSON'));
      }
    });
  });
}

const localToday = (now = new Date()) =>
  `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;

/** Which spoken lines already have a bundled clip: { "<lang>:<text>": true }. */
function voiceStatus(root, doc) {
  const out = {};
  const add = (lang, text) => {
    if (typeof text !== 'string' || !text.trim()) return;
    const key = clipKey(lang, text);
    out[key] = existsSync(join(paths(root).speech, `${slug(key)}.m4a`));
  };
  for (const m of doc.moments ?? []) {
    add('en', m.text?.en);
    add('ar', m.text?.ar);
    if (m.type === 'dua') add('ar', m.textAr);
    for (const s of m.steps ?? []) {
      add('en', s.text?.en);
      add('ar', s.text?.ar);
    }
  }
  return out;
}

/** Runs the content tests with jest; resolves to { ok, output }. */
export function runChecks(root, run = spawn) {
  return new Promise((resolve) => {
    let output = '';
    const child = run('npx', ['jest', ...CHECK_TESTS, '--colors=false'], { cwd: root, env: { ...process.env, CI: '1' } });
    const timer = setTimeout(() => child.kill(), 180000);
    child.stdout?.on('data', (d) => (output += d));
    child.stderr?.on('data', (d) => (output += d));
    child.on('error', (e) => {
      clearTimeout(timer);
      resolve({ ok: false, output: e.message });
    });
    child.on('close', (code) => {
      clearTimeout(timer);
      resolve({ ok: code === 0, output: output.trim().split('\n').slice(-60).join('\n') });
    });
  });
}

/** The studio's HTTP server (not yet listening). */
export function createStudioServer({ root, today = localToday, checks = runChecks }) {
  const ctx = { root };
  const p = paths(root);
  let check = { running: false, ok: null, output: '', at: null };

  const state = () => {
    const config = readDoc(p.config);
    const moments = readDoc(p.moments);
    const emoji = readEmoji(ctx);
    const assets = assetFiles(ctx);
    return {
      today: today(),
      config: config.doc,
      configHash: config.hash,
      configProblems: checkConfig(config.doc),
      moments: moments.doc,
      momentsHash: moments.hash,
      momentProblems: checkMoments(moments.doc, { assets, emoji: Object.keys(emoji) }),
      games: readGames(ctx),
      occasionTable: readOccasionTable(ctx),
      emoji: Object.keys(emoji),
      assets,
      voice: voiceStatus(root, moments.doc),
      check,
    };
  };

  const server = createServer(async (req, res) => {
    if (!isOwnPage(req, server.address()?.port)) return send(res, 403, { error: 'forbidden' });
    const url = new URL(req.url, 'http://localhost');
    const route = url.pathname;
    try {
      if (req.method === 'GET' && PAGE_FILES[route]) {
        const [file, type] = PAGE_FILES[route];
        return sendFile(res, join(HERE, 'studio', file), type);
      }
      if (req.method === 'GET' && route === '/api/state') return send(res, 200, state());
      if (req.method === 'GET' && route === '/api/check') return send(res, 200, check);

      const asset = route.match(/^\/asset\/([^/]+)$/);
      if (req.method === 'GET' && asset) {
        const name = decodeURIComponent(asset[1]);
        if (!ASSET_RE.test(name)) return send(res, 404, { error: 'not found' });
        return sendFile(res, join(p.assets, name), TYPES[extname(name)] ?? 'application/octet-stream');
      }
      const emoji = route.match(/^\/emoji\/([^/]+)$/);
      if (req.method === 'GET' && emoji) {
        const file = readEmoji(ctx)[decodeURIComponent(emoji[1]).replace(/️/g, '')];
        return file ? sendFile(res, join(p.emojiPng, file), 'image/png') : send(res, 404, { error: 'not found' });
      }
      if (req.method === 'GET' && route === '/clip') {
        const lang = url.searchParams.get('lang');
        const text = url.searchParams.get('text') ?? '';
        if (lang !== 'en' && lang !== 'ar') return send(res, 404, { error: 'not found' });
        return sendFile(res, join(p.speech, `${slug(clipKey(lang, text))}.m4a`), 'audio/mp4');
      }

      if (req.method === 'POST' && route === '/api/config') {
        const { config, baseHash } = await readBody(req, SMALL_BODY);
        const problems = checkConfig(config);
        if (problems.length) return send(res, 400, { error: problems.join('\n') });
        const next = { ...config, revision: nextRevision(config.revision, today()) };
        const hash = saveDoc(p.config, next, baseHash);
        return send(res, 200, { ok: true, config: next, configHash: hash });
      }

      if (req.method === 'POST' && route === '/api/moments') {
        const { moments, baseHash } = await readBody(req, SMALL_BODY);
        const { errors } = checkMoments(moments, { assets: assetFiles(ctx), emoji: Object.keys(readEmoji(ctx)) });
        if (errors.length) return send(res, 400, { error: errors.join('\n') });
        const hash = saveDoc(p.moments, moments, baseHash);
        return send(res, 200, { ok: true, momentsHash: hash });
      }

      if (req.method === 'POST' && route === '/api/upload') {
        const { name, data } = await readBody(req, UPLOAD_BODY);
        if (typeof name !== 'string' || typeof data !== 'string') return send(res, 400, { error: 'upload needs { name, data }' });
        try {
          saveAsset(ctx, name, data);
        } catch (e) {
          return send(res, 400, { error: e.message });
        }
        return send(res, 200, { ok: true, assets: assetFiles(ctx) });
      }

      if (req.method === 'POST' && route === '/api/check') {
        if (check.running) return send(res, 409, { error: 'checks are already running' });
        check = { running: true, ok: null, output: '', at: null };
        checks(root).then((r) => (check = { running: false, ...r, at: new Date().toISOString() }));
        return send(res, 202, check);
      }

      return send(res, 404, { error: 'not found' });
    } catch (e) {
      return send(res, e.code === 'CONFLICT' ? 409 : 500, { error: e.message });
    }
  });
  return server;
}

/** Listen on 127.0.0.1 only, trying the next port when one is taken. Resolves to the port. */
export function listen(server, port, tries = 20) {
  return new Promise((resolve, reject) => {
    server.once('error', (e) => {
      if (e.code === 'EADDRINUSE' && tries > 0) resolve(listen(server, port + 1, tries - 1));
      else reject(e);
    });
    server.listen(port, LISTEN_HOST, () => resolve(server.address().port));
  });
}

function openBrowser(url) {
  const cmd = process.platform === 'darwin' ? ['open', [url]] : process.platform === 'win32' ? ['cmd', ['/c', 'start', '', url]] : ['xdg-open', [url]];
  try {
    spawn(cmd[0], cmd[1], { stdio: 'ignore', detached: true }).on('error', () => {}).unref();
  } catch {
    // the URL is printed anyway
  }
}

async function main() {
  writeAssetMap({ root: ROOT });
  const server = createStudioServer({ root: ROOT });
  const port = await listen(server, PORT);
  const url = `http://localhost:${port}`;
  console.log(`Content Studio: ${url}  (Ctrl+C to stop)`);
  if (!process.argv.includes('--no-open')) openBrowser(url);
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  main().catch((e) => {
    console.error(e.message);
    process.exit(1);
  });
}
