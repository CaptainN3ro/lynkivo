// Builds dist/lynkivo/ with exactly the files the server needs for
// `docker compose up -d --build`, plus SHA256SUMS to verify the upload.
// Never included: .env, docker-compose.override.yml, data, node_modules.
// Usage: npm run bundle
import { createHash } from 'node:crypto';
import { execFileSync } from 'node:child_process';
import { mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const OUT = path.join(ROOT, 'dist', 'lynkivo');

const FILES = [
  'server.js', 'security.js', 'colors.js', 'i18n.js', 'runtime-check.js',
  'package.json', 'package-lock.json',
  'dockerfile', '.dockerignore', 'docker-compose.yml',
];

// Warn about uncommitted changes: the bundle uses the working tree as it is.
try {
  const dirty = execFileSync('git', ['status', '--porcelain', '--', ...FILES], { cwd: ROOT, encoding: 'utf8' }).trim();
  if (dirty) console.warn(`⚠️  Nicht committete Änderungen im Bundle:\n${dirty}\n`);
} catch { /* git not available: skip the check */ }

rmSync(OUT, { recursive: true, force: true });
mkdirSync(OUT, { recursive: true });

const sums = [];
for (const f of FILES) {
  // LF line endings for the Linux server, whatever git checked out on Windows
  const content = readFileSync(path.join(ROOT, f), 'utf8').replace(/\r\n/g, '\n');
  writeFileSync(path.join(OUT, f), content);
  sums.push(`${createHash('sha256').update(content).digest('hex')}  ${f}`);
}
writeFileSync(path.join(OUT, 'SHA256SUMS'), sums.join('\n') + '\n');

console.log(`Bundle: ${path.relative(ROOT, OUT)}${path.sep}`);
for (const f of [...FILES, 'SHA256SUMS']) console.log(`  ${f}`);
console.log(`
Upload: Inhalt des Ordners per SFTP in das Projektverzeichnis auf dem Server kopieren
(.env und docker-compose.override.yml dort bleiben unberührt). Dann auf dem Server:

  sha256sum -c SHA256SUMS && rm SHA256SUMS && docker compose up -d --build
`);
