// Rewrites src/content/moments/assets.generated.ts from the files in
// src/content/moments/assets/. The Content Studio does this on every upload;
// run it after adding or removing a file by hand.
//
//   npm run content:assets
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { assetFiles, writeAssetMap } from './core.mjs';

const root = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
const changed = writeAssetMap({ root });
console.log(`${assetFiles({ root }).length} moment asset(s); assets.generated.ts ${changed ? 'updated' : 'already up to date'}.`);
