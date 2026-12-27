import fs from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { negativeQuasiplanes, positiveQuasiplanes, wheelPositions } from '../scripts/planar-portals/wheel.js';

const root = fileURLToPath(new URL('../', import.meta.url));
const fail = message => { throw new Error(message); };
const resolve = (base, rel) => {
  const full = path.resolve(base, rel);
  if (!full.startsWith(root) || !fs.existsSync(full) || !fs.statSync(full).isFile()) {
    fail('Missing or out-of-project file: ' + rel);
  }
  return full;
};
function json(rel) {
  const text = fs.readFileSync(resolve(root, rel), 'utf8');
  const parsed = JSON.parse(text);
  // Parse strings as a unit so braces and quotes inside a translation are ignored.
  const scopes = [];
  for (const [token] of text.matchAll(/"(?:\\.|[^"\\])*"\s*:?|[{}]/g)) {
    if (token === '{') scopes.push(new Set());
    else if (token === '}') scopes.pop();
    else if (token.endsWith(':')) {
      const key = JSON.parse(token.slice(0, -1));
      if (scopes.at(-1).has(key)) fail(rel + ' duplicate key ' + key);
      scopes.at(-1).add(key);
    }
  }
  return parsed;
}
const manifest = json('module.json');
if (manifest.id !== 'master-module') fail('Unexpected module id');
if (!manifest.esmodules?.length) fail('No JS module entry point');
for (const rel of [...manifest.esmodules, ...manifest.styles]) resolve(root, rel);
for (const language of manifest.languages) json(language.path);
const scripts = fs.readdirSync(path.join(root, 'scripts'), { recursive: true })
  .filter(name => name.endsWith('.js'));
for (const rel of scripts) {
  const full = resolve(root, path.join('scripts', rel));
  const code = fs.readFileSync(full, 'utf8');
  const syntax = spawnSync(process.execPath, ['--input-type=module', '--check'], { input: code, encoding: 'utf8' });
  if (syntax.status !== 0) fail(rel + ': ' + (syntax.stderr || syntax.error || 'syntax check failed'));
  const imports = /(?:\bfrom\s*|\bimport\s*(?:\(\s*)?)["'](\.{1,2}\/[^"'\r\n]+)["']/g;
  for (const match of code.matchAll(imports)) resolve(path.dirname(full), match[1]);
}
console.log(`${manifest.id} ${manifest.version}: ${scripts.length} JS files, ${manifest.languages.length} language files and manifest references OK`);

const {planes} = json('assets/planar-portals/planes.json');
if (planes.length !== 40 || planes.filter(plane => plane.hiddenByDefault).length !== 8) fail('Unexpected planar catalogue sizes');
const planeIds = new Set();
const sounds = new Set();
for (const {id, sound, icon, durationSeconds, group, hiddenByDefault} of planes) {
  if (!/^[a-z0-9-]+$/.test(id) || planeIds.has(id)) fail('Invalid or duplicate plane id: ' + id);
  planeIds.add(id);
  if (!new RegExp(`^assets/planar-portals/${id}--[a-z0-9]+\\.ogg$`).test(sound) || sounds.has(sound)) {
    fail('Invalid or duplicate planar sound: ' + sound);
  }
  sounds.add(sound);
  if (fs.readFileSync(resolve(root, sound)).toString('ascii', 0, 4) !== 'OggS') fail('Invalid OGG: ' + sound);
  if (icon !== `assets/planar-portals/icons/${id}.png`) fail('Invalid planar icon path: ' + icon);
  if (fs.readFileSync(resolve(root, icon)).subarray(0, 8).toString('hex') !== '89504e470d0a1a0a') {
    fail('Invalid PNG: ' + icon);
  }
  if (!Number.isFinite(durationSeconds) || durationSeconds <= 0 || hiddenByDefault !== (group === 'legacy')) {
    fail('Invalid planar metadata: ' + id);
  }
}
const placed = [...wheelPositions.map(({id}) => id), 'positive', 'negative', ...positiveQuasiplanes, ...negativeQuasiplanes];
if (placed.length !== planeIds.size || new Set(placed).size !== placed.length || placed.some(id => !planeIds.has(id))) {
  fail('Each catalogue plane must appear exactly once on the Great Wheel or in its energy bands');
}
console.log('Planar Portals: 40 unique planes, Great Wheel coverage and local OGG/PNG assets OK');
