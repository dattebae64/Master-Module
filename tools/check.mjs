import fs from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('../', import.meta.url));
const fail = message => { throw new Error(message); };
const resolve = (base, rel) => {
  const full = path.resolve(base, rel);
  if (!full.startsWith(root) || !fs.existsSync(full) || !fs.statSync(full).isFile()) {
    fail('Missing or out-of-project file: ' + rel);
  }
  return full;
};
const json = (rel) => JSON.parse(fs.readFileSync(resolve(root, rel), 'utf8'));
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
