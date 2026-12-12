// Collects the licence of every package that ends up in the built site into
// dist/THIRD_PARTY_NOTICES.txt (linked from the page footer).
import { execSync } from 'node:child_process';
import { readFileSync, readdirSync, writeFileSync, existsSync } from 'node:fs';
import { join } from 'node:path';

const root = new URL('..', import.meta.url).pathname;
const tree = JSON.parse(execSync('npm ls --all --omit=dev --json', { cwd: root, encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }));
const seen = new Map();
(function walk(deps = {}) {
  for (const [name, d] of Object.entries(deps)) {
    const key = `${name}@${d.version}`;
    if (!seen.has(key) && d.version) seen.set(key, { name, version: d.version, path: d.path });
    walk(d.dependencies);
  }
})(tree.dependencies);

const out = [
  'Recast: third-party software notices',
  '====================================',
  '',
  'Recast itself is released under the MIT licence (see LICENSE in the source repository).',
  'The site bundles the open-source packages below. Each keeps its own licence, reproduced here.',
  'Fonts: Doto and Atkinson Hyperlegible Next are under the SIL Open Font License 1.1.',
  '',
];
for (const { name, version, path } of [...seen.values()].sort((a, b) => a.name.localeCompare(b.name))) {
  const dir = path || join(root, 'node_modules', name);
  const pkg = existsSync(join(dir, 'package.json')) ? JSON.parse(readFileSync(join(dir, 'package.json'), 'utf8')) : {};
  const file = existsSync(dir) && readdirSync(dir).find((f) => /^(licen[cs]e|copying)(\.|$)/i.test(f));
  out.push('-'.repeat(78), `${name} ${version}`, `Licence: ${typeof pkg.license === 'string' ? pkg.license : pkg.license?.type || 'see below'}`);
  if (pkg.repository) out.push(`Source: ${typeof pkg.repository === 'string' ? pkg.repository : pkg.repository.url}`);
  out.push('');
  out.push(file ? readFileSync(join(dir, file), 'utf8').trim() : '(The package ships no licence file; its package.json names the licence above.)');
  out.push('');
}
const dist = join(root, 'dist');
if (existsSync(dist)) writeFileSync(join(dist, 'THIRD_PARTY_NOTICES.txt'), out.join('\n'));
writeFileSync(join(root, 'THIRD_PARTY_NOTICES.txt'), out.join('\n'));
console.log(`notices: ${seen.size} packages`);
