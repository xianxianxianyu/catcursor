import { execFileSync } from 'node:child_process';
import { existsSync, readFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = dirname(fileURLToPath(import.meta.url));
const repoRoot = resolve(__dirname, '..');
const extDir = resolve(repoRoot, 'packages/gnome-extension');

// 1. Ensure removed web/browser-extension packages stay gone
for (const forbidden of ['apps/web', 'packages/extension']) {
  if (existsSync(resolve(repoRoot, forbidden))) {
    throw new Error(`Forbidden non-desktop directory still exists: ${forbidden}`);
  }
}

// 2. Validate metadata.json
const metadataPath = resolve(extDir, 'metadata.json');
const metadata = JSON.parse(readFileSync(metadataPath, 'utf8'));

if (metadata.uuid !== 'catcursor@xianxianxianyu.github.io') {
  throw new Error(`Unexpected GNOME extension UUID: ${metadata.uuid}`);
}
if (!Array.isArray(metadata['shell-version']) || !metadata['shell-version'].includes('50')) {
  throw new Error('metadata.json must include GNOME Shell 50 support');
}
if (!String(metadata.description).includes('https://www.behance.net/bitanpaul')) {
  throw new Error('metadata.json must include Bitan Paul attribution link');
}

// 3. Syntax-check extension.js and prefs.js via Node ESM parser
for (const file of ['extension.js', 'prefs.js']) {
  const fullPath = resolve(extDir, file);
  execFileSync(process.execPath, ['--check', fullPath], { stdio: 'inherit' });
}

// 4. Verify all 6 pets, HiDPI surface scaling, clean disable, and Bitan Paul attribution
const extSource = readFileSync(resolve(extDir, 'extension.js'), 'utf8');
for (const petId of [
  'black-cat',
  'orange-tabby',
  'shiba-corgi',
  'lop-bunny',
  'red-fox',
  'capybara',
]) {
  if (!extSource.includes(`'${petId}'`) && !extSource.includes(`${petId}:`)) {
    throw new Error(`Missing pet definition ${petId} in GNOME extension.js`);
  }
}
for (const requiredToken of [
  'https://www.behance.net/bitanpaul',
  'get_surface_size()',
  'GLib.Source.remove',
  'cr.$dispose()',
  'reactive: false',
  'can_focus: false',
]) {
  if (!extSource.includes(requiredToken)) {
    throw new Error(`Missing required GNOME 50 safeguard "${requiredToken}" in extension.js`);
  }
}

console.log(
  `Verified GNOME Shell extension (${metadata.uuid}, shell-version ${metadata['shell-version'].join('/')})`,
);
