# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## Project Overview

Kids Games — a multi-game Expo React Native app targeting children. Each game is a self-contained module under `src/games/`. Built with Expo SDK 58, React 19.3, React Native 0.88, TypeScript (strict mode).

## Commands

- `npm start` / `npx expo start` — start Metro dev server
- `npx expo start --android` — launch on Android
- `npx expo start --ios` — launch on iOS
- `npx expo start --web` — launch web version
- Install new packages with `npx expo install <pkg>` (ensures SDK compatibility)
- `eas update --channel <preview|production> --environment <same> -m "..."` — OTA JS/asset update (or the `release-ota.yml` workflow). `runtimeVersion` uses the fingerprint policy, so native changes need a store build; `preview` = GitHub APKs, `production` = store builds

## Architecture

**Entry flow:** `index.ts` → `App.tsx` (imports `src/games/` to trigger registrations) → `NavigationContainer` → `RootNavigator`

**`src/` structure follows a modular game pattern:**

- `app/navigation/` — React Navigation setup; `RootNavigator` uses native-stack with hidden headers, screens: `Home`, `GamePlayer`
- `games/` — each game is a self-contained folder with its own `index.tsx` (entry) and `config.ts` (metadata + `registerGame()` call); may also have `components/`, `hooks/`, `utils/`
- `games/_template/` — copy this folder to scaffold a new game (not imported in `src/games/index.ts`; scaffold only)
- `screens/` — `HomeScreen` (2-column game grid with empty state), `GamePlayerScreen` (loads game by `gameId` from registry; wraps in `GameShell` unless `layout.mode === 'bare'`)
- `components/common/` — reusable child-friendly UI: `BigButton` (animated press, 80px), `GameCard` (120x120, emoji+name), `BackButton` (absolute top-left, semi-transparent), `SafeContainer` (SafeAreaView wrapper)
- `components/layout/` — layout wrappers (placeholder)
- `constants/` — `COLORS`, `SPACING`, `BORDER_RADIUS`, `TOUCH_TARGET`, `FONT_SIZES` (child-friendly design tokens; also re-exported from `@/sdk`)
- `sdk/` — SDK platform core (see below)
- `types/` — shared TypeScript definitions
- `hooks/` — shared hooks
- `utils/` — shared helpers

**SDK platform core (`src/sdk/`) — the single import surface for games:**

All games import exclusively from `@/sdk`. The SDK exports:
- **Config & registry**: `registerGame`, `getGame`, `getAllGames`, `getGamesForAge`, `validateGameConfig`, `GameConfig` type, `GameRegistry` type
- **Layout**: `GameShell` (back button + overlay slots), `GameOverlay`, `useGameShell()` hook → `{ showOverlay, hideOverlay }`, `GameShellApi`/`GameShellProps`/`OverlaySlot` types; every RN `<Modal>` passes `supportedOrientations={MODAL_ORIENTATIONS}` (iOS presents it in portrait otherwise, crashing the landscape-only release build; guarded by `modalOrientations.test.ts`)
- **Audio**: `useSound()` → `{ play(intent, options?) }` — plays assets by intent string, respects settings/haptics; free players with `releasePlayer`/`releaseWhenDone`, never `remove()` alone (Android keeps the AudioTrack until GC; past the ~40-track ceiling new clips hang silently in `buffering`). `EXPO_PUBLIC_AUDIO_STRESS=1` builds in a device harness (`src/sdk/audio/dev/trackStress.ts`); `PlayOptions` type. Per-game swaps via `GameConfig.sounds` (`{ 'sfx.win': 'jingle.sax-10' }`), provided to `useSound` through `SoundOverridesContext` by `GamePlayerScreen`; `SoundOverrides` type
- **Speech**: `useSpeech()` → `{ speak(text, { language? }), stop() }` — plays the bundled clip for `"<lang>:<text>"` (Chirp 3 HD "Leda", `src/sdk/assets/audio/speech/`, map in `src/sdk/speech/clips.generated.ts`), falling back to device TTS; never muted by settings. Games build spoken text in a per-game `phrase.ts`, listed in `src/games/voiceCatalog.ts`; `npm run voice:catalog && npm run voice:generate` records clips (key `GOOGLE_TTS_API_KEY` in `.env.local`); `voiceClips.test.ts` guards coverage. `npm run voice:studio` opens the Voice Studio (listen per game, pick/re-record takes, record missing, flags with notes in `scripts/voice/flags.json` — Claude answers with `reply`, never unflags). Rules and workflow in `docs/VOICE.md`
- **Storage**: `createStore<T>(namespace, defaultValue)` → `Store<T>` with `get`/`set`/`subscribe`
- **Progress & levels**: `levelsFromList`/`levelsFromGenerator` → `LevelSource<T>`; `useLevels({ gameId, source })` → `{ status, level, data, score, isLast, start, startOver, advance, finish, addScore, goTo }`; `createProgressStore`, `DEFAULT_PROGRESS`, `Progress`; `resumeStatusFor`, `ResumeStatus`; `ResumePrompt` (Continue/Start-over UI). Opt-in; coarse `{ level, score }` checkpoint persisted under `kg:progress:<gameId>`.
- **Feedback**: `useCelebrate()` → `celebrate('small'|'big', { praise? })` (confetti + random praise over the game, resolves when done; `CelebrationProvider` is mounted by `GamePlayerScreen`/`FlowPlayerScreen`, no-op without one) — use instead of a tap-to-continue modal: `useRoundEnd()` → `{ next(size, go), end(finish) }` is how a game moves on (celebrate, wait for the praise voice, then carry on; `end` is the last round: big celebration, reward, then Home via `GameExitContext`). No Next or Play again buttons. The provider also shows the praise burst and the full-screen Level Up card (closes by itself); `useHintLadder(roundKey)` → `{ miss(), step, firstTry, stars }` implementing the shared hint policy (`hintStepFor`: 1st miss `retry`, 2nd `highlight`, 3rd `reveal`; `starsForMisses`)
- **Tutorials**: `useFirstRun(id)` → `{ status: 'loading'|'show'|'done', complete }` (persisted under `kg:tutorial`); `<DemoHand mode="tap"|"drag" points={[{x,y}]} />` ghost-hand demo in the parent's physical coordinates (RTL-safe); `useIdle(ms, active, id?)` → `{ idle, poke }` to re-show help when a child is stuck (pass the game id: it names the `idle_hint` analytics event). `useGuide({ id, phrase, roundKey, active })` → `{ showDemo, poke, say }` bundles them: says the prompt each round, shows the hand on first play, repeats both when idle (the default for a new game; call it in the round component so the journey gets it too). Pass `pointsAtAnswer: true` when the hand points at the right answer: it then only teaches the first play and idle just repeats the prompt, so waiting never gives the answer away — answer help comes from wrong tries (the hint ladder). `<AreaDemo mode="tap"|"sweep" at? />` is a DemoHand that sizes itself to its parent. `useChoiceHints(roundKey)` → `{ miss(correct), hintIndex, revealCorrect, misses }` applies the hint ladder to tap-the-answer rounds, with `<HintPulse active>` for the highlight; `useFlowRound` returns `hintIndex`/`revealCorrect` too. Reference integrations: `mouse-maze` (first-run drag demo; the route hand only after wall bumps, `useMazeHelp`), `count-and-pop` (hint ladder + celebrations; `useAdaptive` tier gates its harder modes), `shape-detective` (`useGuide` + `useChoiceHints`)
- **Buddy & mascot**: the child picks a buddy on first launch — Mariam or Anas — via the Home `BuddyPicker`; a saved id that isn't a current buddy (old `lulu`/`zain`) counts as unpicked, so the picker shows again. `useBuddy()` / `useBuddyPicked()` / `chooseBuddy(id)` / `currentBuddy()` (`src/sdk/buddy`, stored as `settings.buddy`, null until picked). Looks: `BUDDY_LOOKS` (Mariam: `mariam` pigtails (default, on the picker) / `mariamHijab`; Anas: `anas`), `useBuddyArt(buddy?)` → the saved look, `chooseLook(buddy, art)` (wardrobe Looks tab, stored under `kg:buddy-look`). `welcomeIntent(buddy, lang)` → the buddy's welcome clip (`<buddy>.welcome.<lang>`), played on pick and on tap. `Mascot` (2D PNG poses `wave`/`cheer`/`point`/`encourage` per look in `MASCOT_POSES`; all art points right and mirrors for RTL; `buddy`/`look` props override; `wearing` draws wardrobe items as stickers from per-pose head anchors in `HEADS`), `MascotHelper` (corner pop-in by pose, null hides), `BuddyFigure` (the big buddy on Home, wardrobe, celebrations, level-up and the break screen: `mood` idle/wave/cheer/encourage/point, wears the saved outfit and look, `interactive` = tap to hop + cheer + welcome line). Art: Weave (Nano Banana 2.1) pose sheets cut to 480px transparent PNGs; no 3D buddy yet. Custom names: a grown-up can rename the buddy (picker step after choosing, or Settings → Buddy name; `BuddyNameSheet`, behind `ParentGate`). `useBuddyLabel(buddy?)` → custom name or `t('buddy.<id>.name')` (pass it as `{{name}}` to `buddy.<id>.wardrobeA11y`/`rest`); `useWelcome().say(buddy)` plays the recorded clip for a custom name, else the bundled line; names + clip URIs stored on device (`src/sdk/buddy/names.ts`, kg:buddy-name). Clips come from the `workers/buddy-voice` Cloudflare Worker (Gemini TTS, R2 cache keyed by a hash of the text; see its README) via `recordWelcome()` (`src/sdk/buddy/voiceApi.ts`); hidden unless `EXPO_PUBLIC_VOICE_API_URL` + `EXPO_PUBLIC_VOICE_APP_KEY` are set. Buddy-specific lines use `t(`buddy.${buddy}.…`)` (Arabic grammatical gender differs per buddy)
- **3D models** (`src/sdk/three/models.ts`): `useModel3D(source, size, fit?)` → a size-normalised clone of a bundled model (null while loading; keep a primitive fallback), `preloadModels3D(sources)`, `ModelSource` (`{ glb, rgba? }`). Textured models (e.g. Higgsfield Image to 3D) go through `Blender -b -P scripts/3d/prep_glb.py -- in.glb out.glb [--tris N] [--tex 256]`, which writes a texture-free GLB plus a raw `.rgba` texture (RN can't decode GLB images). 3D boards are drop-in renderers over the 2D game logic, lazy-loaded with the 2D view as the Suspense fallback (`mouse-maze/components/MazeStage.tsx`, Balloon Archer and Turbo Road `Playfield3D`, Simple Pairs `GameBoard3D`, Candy Catch `CatchScene3D` reading the reanimated loop's shared values, Shape Detective uses pre-rendered clay sprites from `scripts/3d/render_shapes.py`, Animal Safari 12-frame turnaround sprite sheets of its models (`AnimalSprite` via ListenFindBoard's `renderImage` slot; render with `scripts/3d/safari_sprites`, three.js in a browser) — the cheap option when many small 3D objects share a screen). `sam_3_3d` (1 credit) is a cheap alternative to `image_to_3d` (30) for simple props; the prep script welds UV seams, smooths normals and bleeds texture islands so decimated meshes stay crack-free. Emoji art can be a texture: `new TextureLoader().load(getEmojiImage(e))` (react-three-fiber native patches TextureLoader for bundled images)
- **3D safety** (`src/sdk/three/support.ts`): every 3D board mounts through `<Stage3D id fallback={2D} required?>` (replaces the bare `Suspense`) and draws its canvas with `Canvas3D` from `@/sdk/three/Canvas3D` (kept out of the barrel), never r3f's `Canvas`. `useGl3D()` → `'off'|'on'` (off on 2 GB-class Android, by reported RAM); one canvas per board — many small 3D things on one screen are pre-rendered sprites instead; contexts start one at a time; a crash while a context starts (expo-gl throws natively on `eglChooseConfig`) leaves a `kg:gl3d` marker that turns 3D off for that build. Games with no 2D board set `needs3D: true` (hidden on Home where 3D is off)
- **Errors**: `ErrorBoundary` (`where`, `fallback`, `onError`) + `reportError` → anonymous `app_error` events; App wraps the navigator (`CrashScreen`), `GamePlayerScreen` sends a throwing game Home, the journey skips a throwing unit; `installErrorReporting()` reports uncaught errors before RN's handler runs
- **Levels & wardrobe** (`src/sdk/player/`): `levelInfo(stars)` (player level derived from lifetime stars; `onLevelUp` in rewards fires when it rises), `OUTFITS` / `useWearing()` / `wear(slot, id)` (hats and glasses unlocked by level, drawn on the buddy by `Mascot`)
- **Content config** (`src/sdk/content/`): one bundled JSON, `src/content/config.json` (`AppContentConfig`: `catalogue` / `themes` / `moments`), read via `getContentConfig()` / `useContentConfig()`. Edited with the **Content Studio** (`npm run content:studio`, local page: catalogue, themes + date table, moment cadence, and writing / previewing / signing off moments; see `docs/CONTENT.md`). `validateContentConfig` never throws: a broken document falls back to `SAFE_DEFAULT` (today's behaviour), a bad part is dropped or clamped; problems go out once as `app_error` (`where: 'content-config'`). Phase 2 fetches the same shape remotely (epic #123). **Catalogue**: `visibleGames()` (registry) drops `catalogue.hidden` and `GameConfig.dark` games not in `catalogue.enabled`, then orders `catalogue.order` first; Home, `gamesForBand`, `selectedAdapters` and `eligibleGameIds` all go through it (`isGameHidden(id)` never hides non-game ids)
- **Occasion themes** (`src/sdk/occasion/`): Ramadan / Eid al-Fitr / Eid al-Adha skins. `activeOccasion(today, themes)` is pure: `themes.force`, then `themes.dates` overrides, then `OCCASION_TABLE` (`dates.generated.ts`, 1448–1455 AH from Node's Umm al-Qura calendar via `node scripts/occasion/generate-dates.mjs`; never computed at runtime, Hermes' Hijri support is unreliable). `useOccasion()` (`useActiveOccasion.ts`, kept light) → `OccasionTheme | null`: `garland` (a drooping string of lights drawn by `Garland` across the top of Home via `PopBackdrop`'s `garland` prop and of the journey via `SceneCanvas`), `journeyBackdrop`, and `companion` (stands beside every `BuddyFigure` during the occasion, never worn; `companion={false}` hides it). Art pieces are `OccasionArt` (`fanoos` = a stand-in lantern drawn from Views, `emoji`, or `image` for the illustrated PNGs) drawn by `ArtPiece`. `useOccasionWelcome(theme, active)` on Home: once-a-day greeting (`occasionPhrase`, in the voice catalogue) + `occasion_seen`, and once per occasion each year the `OccasionGift` card showing the companion (`unlockGift('<companion>:<year>')`, `kg:outfit-gifts`). Design tokens are not re-themed
- **Journey moments** (`src/sdk/moments/`): ayah / hadith / dua / wudu-salah how-to units slotted into the guided journey. Content lives in `src/content/moments/moments.json` (text inline en + ar, files in `./assets` mapped by the generated `assets.generated.ts`), built by `fromJson.ts` into `MOMENTS` + the `moments` translations and registered by `index.ts` (imported by `App.tsx`). Entries marked `draft` never ship; a dev build shows them with `EXPO_PUBLIC_MOMENTS_DRAFTS=1`. Every spoken line has an uploaded recording per language (`voice` / `voiceAr` / step `voice`), required for a signed-off moment (no synthetic voice ships; drafts fall back to the device voice via `useMomentVoice`); moments are not in the voice catalogue. `validateMoments` drops any moment without `reviewedBy` + `reviewedOn`, a `source` (book + number), or for an ayah `recitation.permission`; `content.test.ts` fails CI on a drop. `insertMoments` / `journeySequence` (flow) put a moment after every `moments.every` game units, at most `maxPerJourney` (0–20, `null` = no limit; never more than the moments available), never last; `firstOpenStep` skips slots the child is already past, so moments never come back to back; progress counts them as `done.moments` (`MOMENTS_ID`). `useJourneyMoments()` → `{ adapter, every, max } | null` (config `moments.enabled` + `settings.momentsEnabled` + content), passed to `useFlow({ adapters, moments })` by `FlowPlayerScreen` and to `journeySequence` by Home. Units (`MomentUnit`): `AyahView` (real recitation, not muted by the sound setting, check button only after it ends, no SFX over it), `VoicedView`, `HowToView` (tap the next step, 3 choices, `useChoiceHints`; how-tos split into 3–4 step units). Events `moment_shown` / `moment_done`
- **Settings**: `useSettings()` hook, `settingsStore`, `DEFAULT_SETTINGS`, `Settings` type (`soundEnabled`, `hapticsEnabled`, `ageBand`, `language`, `analyticsEnabled`, `momentsEnabled`)
- **Analytics**: `track(event, props)` (typed catalogue in `analytics/events.ts`), `usePlaySession(gameId, mode)` (game_start/game_end, mounted by `GamePlayerScreen`/`FlowPlayerScreen`); `round_complete` fires from `awardStars` (with `misses`/`hint` from the hint ladder); player screens mark why a session ended with `markSessionEnd`. Vendor-neutral: backends are `AnalyticsSink`s in `src/sdk/analytics/sinks/` (only place a vendor SDK may be imported — guarded by a test), picked in `analytics/init.ts` from `EXPO_PUBLIC_ANALYTICS_*` EAS env vars (PostHog EU, anonymous). Parent opt-out in Settings. See `docs/ANALYTICS.md`
- **i18n**: `useTranslation()` → `{ t }` (call `t('<namespace>:key')`); `registerTranslations(namespace, { en, ar })` (mirrors `registerGame` — register from a per-game `i18n.ts` side-effect imported in that game's `config.ts`); `useLanguage()` → `{ language, meta, changeLanguage }`; `LANGUAGES`, `DEFAULT_LANGUAGE`, `languageMeta`, `isRTL`, `LanguageCode`; `gameName(config)`/`gameDescription(config)` (resolve `<id>:meta.name`/`meta.description`, fall back to config); `applyLanguage`/`bootstrapLanguage`/`currentLanguage`. See **Internationalization** below.
- **Age**: `AGE_BANDS` (toddler 2–3, preschool 3–5, early 5–7, kids 7–10), `bandsForGame(config)`, `gamesForBand(bandId)`, `AgeBand` type — band labels are translated via `t('ageBands.<id>')`, not the `label` field
- **Assets**: `ASSETS` manifest, `getAsset(id)`, `findAssets({ type?, tags? })`, `pickAsset(intent)`, `pickModule(intent)` (random variant), `AssetId`/`AssetEntry`/`AssetType` types
- **Design tokens** ("Pop Quest" comic-pop system): `COLORS` (cream canvas, one navy `ink` for every outline/shadow/label, grape `brand`), `POP` (named chrome colours: `zap` yellow, `grape`, `bubblegum`, `splash`, `lime`, `night`), `ACCENTS` (per-game accent families: `green`/`orange`/`coral`/`purple`/`blue`/`pink`, each `{ base, deep, tint }`) + `AccentName`, `OUTLINE` (`thin`/`base`/`thick` ink border widths + `color`), `SPACING`, `BORDER_RADIUS`, `TOUCH_TARGET`, `FONT_SIZES`, `SHADOWS` (hard offset ink `boxShadow` fragments `sm`/`md`/`lg`, no blur), `FONTS` (`display`=Lilita One, `body`/`bodySemi`/`bodyExtra`=Nunito 800/700/900; loaded in `App.tsx` via `useFonts`)
- **UI primitives**: `PressableButton` (outlined CTA that drops onto its hard shadow when pressed — the standard button) / `BigButton` (title wrapper over it), `IconButton` (outlined round control; `glyph` or `children`), `Icon` (Ionicons chrome icons; directional arrows mirror under RTL), `AppBar` (back · start-aligned title · action slot), `Chip` (pill filter; `icon`/`emoji` show a picture and make `label` the screen-reader name), `HudPill` + `hudTextStyle` (in-game counters), `EmojiFrame` (tinted rounded emoji), `ClayEmoji` (an emoji as its 3D clay-toy picture from `src/sdk/assets/clay/`, `getClayImage`; falls back to `EmojiImage`), `Star`, `GameCard` (home tile; shows the game's illustrated `GameConfig.cover` art — or its `coverByLanguage` entry for the active language, via `gameCover(game)` — falling back to the `icon` emoji), `BackButton`, `SafeContainer`

**Design-system adherence (applies to all games & screens):** Build UI from the tokens and primitives above — do **not** hardcode hex colors, use system fonts, or hand-roll buttons/headers/shadows. Every card/panel/tile/dialog wears an ink outline (`borderWidth: OUTLINE.base`, `borderColor: OUTLINE.color`) plus a `SHADOWS.*` hard shadow; grown-up screens (Settings) keep the outline but stay calm (no motion, no loud fills). Looping motion goes through `useLoop` in `src/components/pop/motion.ts`, which honours Reduce Motion. Apply `FONTS.display` to headings/buttons and `FONTS.body*` to body text; use `SHADOWS.*` not inline shadow objects; use `ACCENTS`/`COLORS` not raw hex. Each game sets an `accent: AccentName` in its config (drives its home tile + themable controls). The chunky `PressableButton` is the default CTA; `AppBar` is the canonical header.

**Pre-readers come first (ages 2.5–6):** child-facing screens show pictures, icons and voice, not sentences. Keep the wording as `accessibilityLabel` (`PressableButton` children + `accessibilityLabel`, `Chip` `icon`/`emoji`). Text stays only on grown-up screens and for letters/numbers that are the lesson. No scores, level numbers or counts: show progress as stars, pips or a bar (`Star`, `ProgressBar`).

**Internationalization (`src/sdk/i18n/`) — English + Arabic, full RTL:**

Built on `i18next` + `react-i18next` + `expo-localization`. The app ships English and Arabic; Arabic runs with **full RTL layout mirroring**.

- **No hardcoded user-facing strings.** Every label/title/placeholder/`accessibilityLabel`/`<Text>` goes through `t()`. Keep emoji and asset-intent strings literal.
- **Per-game ownership (no shared catalog).** Each game owns `locales/en.ts` + `locales/ar.ts` + `i18n.ts`. `en.ts` exports `const en = {...} as const` plus the `GameTranslations` structural type; `ar.ts` is typed `: GameTranslations` so TS enforces matching keys (not values). `i18n.ts` calls `registerTranslations('<gameId>', { en, ar })` and is imported at the top of that game's `config.ts`. Register `meta.name`/`meta.description` so the home tile + header localize. Namespace = game `id`; call sites use `t('<id>:section.key')`. `src/games/index.ts` needs no edit.
- **Core (non-game) strings** live in `src/sdk/i18n/locales/{en,ar}.ts` under the `core` namespace (default ns — call `t('home.title')` without prefix from screens). Covers Home, Settings, GamePlayer, age-band labels, shared SDK chrome.
- **Language switch** (SettingsScreen): `useLanguage().changeLanguage(code)` persists to settings + applies to i18n; if RTL-ness changes it returns `needsReload` → show the "Switching…" notice + `reloadApp()` (`expo-updates` in prod, `DevSettings` in dev). `forceRTL` only takes effect after reload.
- **Fonts are language-aware** via `FONTS` — Latin (Lilita One/Nunito) for LTR, Baloo Bhaijaan 2 (display) + IBM Plex Sans Arabic (body) for RTL — keyed off `I18nManager.isRTL` (synchronously correct at `StyleSheet.create()` time; do **not** key UI off `i18n.language`, which isn't set until App's effect). Existing `FONTS.display` call sites need no change.
- **RTL rules for games:** absolute `left`/`right` → `start`/`end`; flip directional glyphs (`←`/`→`/`‹`/`›`) via `I18nManager.isRTL`; pin number/coordinate sequences (and physics/grid/drag coordinate math that assumes a left origin) with `direction: 'ltr'` or leave physically pinned — RN does **not** auto-mirror absolute coords or transforms.
- **Translate meaningfully, not literally** — warm, kid-friendly Arabic; Western digits for numbers.
- **Guard:** `src/sdk/i18n/__tests__/keys.test.ts` asserts every requested key resolves (≠ the raw key) in both languages — add new user-facing keys there.

**Asset manifest + tag vocabulary (`src/sdk/assets/manifest.ts`):**

Shared audio assets — soft CC0 clips from Kenney in `src/sdk/assets/audio/cc0/` (credited in root `CREDITS.md`) — referenced by intent string via `useSound().play(intent)`. Each intent carries **several interchangeable variants** in its `modules` list; `play()` picks one at random (via `pickModule`) so repeated sounds don't feel monotonous. All clips are normalized to one loudness (−25 dBFS active RMS, peak ≤ −6 dBFS) — keep new clips at that level. Controlled tags:
- `sfx.pop` — tags: `pop`, `flip`, `tap`, `ui`, `select`
- `sfx.success` — tags: `success`, `match`, `reward`, `correct`, `collect`
- `sfx.win` — tags: `win`, `celebration`, `complete`, `levelup`
- `sfx.wrong` — tags: `wrong`, `mismatch`, `error`, `incorrect`, `lose`
- `sfx.powerup` — tags: `powerup`, `boost`, `upgrade`
- `sfx.transition` — tags: `transition`, `teleport`, `whoosh`, `appear`, `next`
- `sfx.balloon` — tags: `balloon` (soft pentatonic bloop per pop)
- `sfx.hit` — tags: `hit`, `bump`, `thud`, `hurt`, `damage`
- `sfx.crash` — tags: `crash` (Turbo Road collision); `sfx.turbo` — tags: `turbo` (boost whoosh)
- `jingle.*` — 12 per-game win jingles `jingle.{pizzi,steel,sax}-{02,06,10,15}` (no tags; chosen by id in a game's `sounds` config). **Every game sets its own distinct `sounds: { 'sfx.win': 'jingle.…' }`** — guarded by `src/games/__tests__/winJingles.test.ts`.

To add an asset: drop the file(s) in `src/sdk/assets/<type>/` and add a tagged entry to `manifest.ts` with a `modules: [...]` list (one or more variants).

**Core types (`src/types/index.ts`):**

- `RootStackParamList` — navigation param list: `Home`, `GamePlayer` (takes `gameId`), `Settings`, `FlowPlayer`, `Wardrobe`
- `ChildProfile` — player profile (for future use)

`GameConfig` and `GameRegistry` are defined in `src/sdk/config/types.ts` and re-exported from `@/sdk`.

**Game registry (`src/sdk/config/registry.ts`):**

- `registerGame(config)` — validates then adds a `GameConfig` to the central registry
- `getGame(id)` / `getAllGames()` / `getGamesForAge(age)` — query helpers
- Games self-register: each game's `config.ts` calls `registerGame()` (from `@/sdk`), then is imported in `src/games/index.ts`

**Adding a new game:** copy `src/games/_template/` to `src/games/<game-name>/`, update `config.ts` (import `registerGame` from `@/sdk`), then import the config in `src/games/index.ts`. See `src/games/HOW_TO_ADD_GAME.md` for the full guide and checklist.

**Registration flow:** `App.tsx` imports `src/games/index.ts` → that file has side-effect imports for each game's `config.ts` → each config calls `registerGame()` → `HomeScreen` calls `getAllGames()` to render the grid.

**Template (`src/games/_template/`)** includes: root component (`index.tsx`) using `useSound` and `useGameShell` from `@/sdk`, and `config.ts` calling `registerGame` from `@/sdk`. The template is NOT imported in `src/games/index.ts`.

**Layout modes (controlled by `GameConfig.layout.mode`):**
- `shell` (default) — `GamePlayerScreen` wraps the game in `GameShell`; use `useGameShell()` for overlays/score
- `bare` — `GamePlayerScreen` renders only an absolute `BackButton`; game manages its own layout. Examples: `simple-pairs`, `color-mixer`

**AI skill:** `.claude/skills/kids-games-dev/SKILL.md` — covers scaffolding, SDK usage, asset selection, layout modes, age bands, and config schema. Triggers automatically in Claude Code for game-related tasks.

**Store screenshots:** `.claude/skills/store-screenshots/SKILL.md` — emulator capture (`screenshots/capture.sh`) + gallery composer (`screenshots/render.js`) for Play and App Store, en + ar.

**Wiki maintenance:** `.claude/skills/almanac-refresh/SKILL.md` — how to bring the `almanac/` CodeAlmanac wiki back in sync with the code (range ingests, sync, garden, validate).

## Key Dependencies

- `@react-navigation/native` + `@react-navigation/native-stack` — navigation
- `react-native-screens`, `react-native-safe-area-context`, `react-native-gesture-handler` — navigation peer deps
- `expo-screen-orientation` — orientation control per game
- `expo-audio` — sound effects and audio
- `expo-speech` — device-TTS fallback for spoken prompts without a bundled clip
- `react-native-reanimated` + `react-native-worklets` — UI-thread game motion (`@/sdk` `useGameLoop`); needs the `react-native-worklets/plugin` babel plugin last in the list, and ships only via a native/EAS build, never OTA

## HomeScreen

- Zap-yellow `PopBackdrop`; top bar: `LevelPill` (→ Wardrobe), stars pill (→ Wardrobe), sound, language, grown-ups (→ Settings)
- Start column: interactive `BuddyFigure`, sized to the column
- One horizontal rail (sized by `onLayout`): the `FeaturedCard` guided adventure, then column-major `GameCard` tiles (cover art only, no title); icon `Chip`s (`GameConfig.category`: numbers/words/action/puzzles) filter it
- First launch (and once for existing players): the full-screen `BuddyPicker` until a buddy is chosen
- Portrait falls back to a stacked layout with a wrapping grid
- Navigation props typed via `NativeStackScreenProps<RootStackParamList, 'Home'>`

## Configuration

- TypeScript strict mode enabled, extends `expo/tsconfig.base`
- New Architecture enabled (`newArchEnabled: true` in app.json)
- Android edge-to-edge rendering enabled
- Web not configured (no `react-dom` / `react-native-web`)

## Skill routing

When the user's request matches an available skill, invoke it via the Skill tool. When in doubt, invoke the skill.

Key routing rules:
- Product ideas/brainstorming → invoke /office-hours
- Strategy/scope → invoke /plan-ceo-review
- Architecture → invoke /plan-eng-review
- Design system/plan review → invoke /design-consultation or /plan-design-review
- Full review pipeline → invoke /autoplan
- Bugs/errors → invoke /investigate
- QA/testing site behavior → invoke /qa or /qa-only
- Code review/diff check → invoke /review
- Visual polish → invoke /design-review
- Ship/deploy/PR → invoke /ship or /land-and-deploy
- Save progress → invoke /context-save
- Resume context → invoke /context-restore
- Author a backlog-ready spec/issue → invoke /spec
