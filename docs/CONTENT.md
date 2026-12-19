# Content Studio

A local page for what the app shows without a code change: which games show and in
what order, the occasion theme, and the journey moments (ayah, hadith, dua, wudu and
salah how-tos). It edits two files; a running dev app reloads with each save, so you
review on your computer and glance at the device, without a build.

```bash
npm run content:studio
```

It opens `http://localhost:4327` (the next free port if that one is taken) and only
answers its own page on 127.0.0.1.

| File | What | Edited in |
|---|---|---|
| `src/content/config.json` | catalogue, themes, moment cadence (`AppContentConfig`) | Themes, Games, Moments (top card) |
| `src/content/moments/moments.json` | the moments themselves | Moments |
| `src/content/moments/assets/` | pictures and recitations | Moments → Upload |
| `src/content/moments/assets.generated.ts` | file name → `require()` map (generated) | written on upload, or `npm run content:assets` |

Each config save bumps `revision` (`YYYY-MM-DD.n`, the phase 2 cache key). A save is
refused if the file changed on disk since the page loaded (reload, then redo it).

## Tabs

- **Themes**: what the app shows on any date, forcing a theme (for testing on a device;
  set it back to *Follow the calendar* before a release), and the bundled Umm al-Qura
  windows for 1448–1455 AH with per-year overrides. Check each against
  [ummulqura.org.sa](https://www.ummulqura.org.sa).
- **Games**: Home order (▲▼ writes the full order; *Reset order* clears it), hide a
  game, turn on a game that ships with `dark: true`.
- **Moments**: moments on/off, cadence, kinds; then the list, an editor per type, a
  preview, the voice lines, and the review card. Cadence: a moment sits after every
  `every` games (at least 2) at fixed points in the journey, not on a timer, up to
  `maxPerJourney` (0–20, or *no limit* = `null`). A journey never repeats a moment, so
  it also shows at most as many as are ready. Slots a child is already past when
  moments are turned on (or more are added) are skipped, so moments never pile up.

**Run checks** runs the content tests with jest (`src/content`, `src/sdk/content`,
`src/sdk/moments`, `src/sdk/occasion`), the same ones CI runs. The page's own problem
lists are a quick mirror of the app's validators (`scripts/content/studio/model.mjs`).

## Moments: draft → review → ready

1. **New moment** (+ Ayah / Hadith / Dua / How-to) starts as a **draft**. Fill it in;
   the red box lists what's still missing. A picture is a file in `assets/` or a
   bundled emoji (`emoji:🌙`) as a stand-in. Every line the moment says needs an
   uploaded **recording** per language (*Recording…* fields, Upload…): a hadith's text,
   a dua's meaning and the dua itself, each how-to step.
2. **Try it in the app.** Drafts never ship. A dev build shows them when started with
   the flag (set moments on, and a low `every` so they come up fast):
   ```bash
   EXPO_PUBLIC_MOMENTS_DRAFTS=1 npx expo start
   ```
3. **Review.** A named person checks the text, the source and the picture, and signs
   off in the Review card (name + date). That clears `draft`: the moment ships.
   Editing anything but the notes afterwards sends it back to draft for a new review.
4. **Voice.** No synthetic voice ships for moments: sign-off needs a recording for every
   line, and the app skips (and CI fails on) a signed-off moment missing one. A draft
   without recordings uses the device voice in a dev build, and the studio preview uses
   this computer's voice, both for testing only. Moments are not in the voice catalogue.
5. **Commit** `moments.json` (and any new assets). CI (`src/content/moments/__tests__`)
   fails if a non-draft moment is incomplete, unsourced, unreviewed or points at a
   missing file, or if `assets.generated.ts` is out of step with `assets/`.

Rules per type (enforced by `src/sdk/moments/validate.ts`): every moment needs
`reviewedBy` + `reviewedOn`; hadith, dua and how-to need `source.book` + `source.number`
(hadith also `grade`: sahih or hasan); an ayah needs its recitation file and
`recitation.permission` (the basis for bundling the audio); a how-to needs 3+ steps.
Illustrations: modest, no depiction of prophets, in the Pop Quest style.

## How it fits

`moments.json` holds text inline in both languages; `src/content/moments/fromJson.ts`
turns it into the app's `Moment` objects and registers the `moments` translations
(keys `<id>.text`, `<id>.meaning`, `<id>.step<n>`), so the views and the engine are
unchanged. Phase 2 can serve the same `config.json` from the Worker; the studio is
local-only and has no remote side.
