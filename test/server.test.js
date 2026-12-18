// Integration tests: start server.js with a temporary DATA_DIR and run the acceptance checks via HTTP.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { mkdtempSync, readdirSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const PASSWORD = 'test-master-password';
const PORT = 3900 + Math.floor(Math.random() * 90);
const BASE = `http://127.0.0.1:${PORT}`;
let dataDir, proc;

// 1x1 PNG
const PNG = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==', 'base64');

before(async () => {
  dataDir = mkdtempSync(path.join(tmpdir(), 'lynkivo-test-'));
  // cwd = dataDir so dotenv does not pick up the project's real .env
  proc = spawn(process.execPath, [path.join(ROOT, 'server.js')], {
    cwd: dataDir,
    env: { ...process.env, MASTER_PASSWORD: PASSWORD, SESSION_SECRET: 'x'.repeat(40), BASE_URL: 'https://lnk.test',
           PORT: String(PORT), DATA_DIR: dataDir, COOKIE_SECURE: 'true', TRUST_PROXY: '1' },
    stdio: ['ignore', 'pipe', 'pipe'],
  });
  let log = '';
  proc.stdout.on('data', d => { log += d; });
  proc.stderr.on('data', d => { log += d; });
  for (let i = 0; i < 50; i++) {
    try { await fetch(`${BASE}/login`); return; } catch { await new Promise(r => setTimeout(r, 100)); }
  }
  throw new Error('Server startet nicht:\n' + log);
});
after(() => { proc?.kill(); rmSync(dataDir, { recursive: true, force: true }); });

// Each test uses its own client IP so the rate limiters do not interfere.
let ipCounter = 10;
const newIp = () => `203.0.113.${ipCounter++}`;

// Requests look like they come through the HTTPS reverse proxy (needed for the Secure cookie).
function req(p, { ip, cookie, ...opts } = {}) {
  return fetch(BASE + p, {
    redirect: 'manual', ...opts,
    headers: { 'X-Forwarded-Proto': 'https', 'X-Forwarded-For': ip, ...(cookie ? { Cookie: cookie } : {}), ...opts.headers },
  });
}
const form = obj => ({ method: 'POST', body: new URLSearchParams(obj) });

async function login(ip = newIp()) {
  const res = await req('/login', { ip, ...form({ password: PASSWORD }) });
  assert.equal(res.status, 302);
  const set = res.headers.get('set-cookie');
  assert.ok(set, 'kein Session-Cookie');
  return { ip, cookie: set.split(';')[0], setCookie: set };
}
const uploadsList = () => readdirSync(path.join(dataDir, 'uploads'));

test('404-Seite escaped den Slug (Abnahme 2)', async () => {
  const res = await req('/%3Cb%3Etest%3C%2Fb%3E', { ip: newIp() });
  assert.equal(res.status, 404);
  const html = await res.text();
  assert.ok(!html.includes('<b>test</b>'));
  assert.ok(html.includes('&#60;b&#62;test&#60;/b&#62;'));
});

test('Dashboard-Toast: Slug landet als String-Literal (Abnahme 3)', async () => {
  const s = await login();
  const res = await req('/admin?success=created&slug=%27)%3Balert(1)%2F%2F', s);
  const html = await res.text();
  assert.ok(html.includes(`showToast('ok',"Kurzlink erstellt: /');alert(1)//")`), 'Toast-Aufruf fehlt oder ist falsch kodiert');
  const res2 = await req('/admin?error=slug_taken&slug=%3C%2Fscript%3E%3Cscript%3Ealert(1)%3C%2Fscript%3E', s);
  assert.ok(!(await res2.text()).includes('</script><script>alert(1)'));
});

test('ungültige Slugs werden abgelehnt (Abnahme 4)', async () => {
  const s = await login();
  for (const slug of ['<script>', '__proto__', 'constructor', 'admin', 'a/b']) {
    const res = await req('/admin/create', { ...s, ...form({ slug, target: 'https://example.com' }) });
    assert.equal(res.headers.get('location'), '/admin?error=invalid_slug', slug);
  }
  const api = slug => req('/api/links', { ip: newIp(), method: 'POST', headers: { Authorization: `Bearer ${PASSWORD}`, 'Content-Type': 'application/json' },
                                         body: JSON.stringify({ slug, target: 'https://example.com' }) });
  assert.equal((await api('__proto__')).status, 400);
  assert.equal((await api('<script>')).status, 400);
  assert.equal((await api('gueltig_1')).status, 201);
  const db = JSON.parse(readFileSync(path.join(dataDir, 'db.json'), 'utf8'));
  assert.deepEqual(Object.keys(db.links), ['gueltig_1']);
});

test('__proto__ in Update/Redirect erreicht Object.prototype nicht', async () => {
  const s = await login();
  const res = await req('/admin/update/__proto__', { ...s, ...form({ target: 'https://evil.example' }) });
  assert.equal(res.headers.get('location'), '/admin?error=not_found');
  assert.equal((await req('/__proto__', { ip: newIp() })).status, 404);
  assert.equal((await req('/constructor', { ip: newIp() })).status, 404);
});

test('Link-Ziele nur http(s)', async () => {
  const s = await login();
  const res = await req('/admin/create', { ...s, ...form({ slug: 'js', target: 'javascript:alert(1)' }) });
  assert.equal(res.headers.get('location'), '/admin?error=invalid_url');
});

test('Redirect und gebündelte Hits', async () => {
  const s = await login();
  await req('/admin/create', { ...s, ...form({ slug: 'hit', target: 'https://example.com/x' }) });
  for (let i = 0; i < 3; i++) {
    const r = await req('/hit', { ip: newIp() });
    assert.equal(r.status, 302);
    assert.equal(r.headers.get('location'), 'https://example.com/x');
  }
  const list = await (await req('/api/links', { ip: newIp(), headers: { Authorization: `Bearer ${PASSWORD}` } })).json();
  assert.equal(list.links.find(l => l.slug === 'hit').hits, 3);
});

test('mehr als 5 falsche Logins → 429 (Abnahme 5)', async () => {
  const ip = newIp();
  for (let i = 0; i < 5; i++) assert.equal((await req('/login', { ip, ...form({ password: 'falsch' }) })).status, 401);
  assert.equal((await req('/login', { ip, ...form({ password: 'falsch' }) })).status, 429);
  // even the right password is blocked now for this IP
  assert.equal((await req('/login', { ip, ...form({ password: PASSWORD }) })).status, 429);
  // other IPs are unaffected
  await login();
});

test('falsche API-Keys → 429 nach 10 Versuchen', async () => {
  const ip = newIp();
  const call = key => req('/api/links', { ip, headers: { Authorization: `Bearer ${key}` } });
  for (let i = 0; i < 10; i++) assert.equal((await call('falsch')).status, 401);
  assert.equal((await call('falsch')).status, 429);
});

test('Session-Cookie: Secure, HttpOnly, SameSite=Lax (Abnahme 9)', async () => {
  const { setCookie } = await login();
  assert.match(setCookie, /;\s*Secure/i);
  assert.match(setCookie, /;\s*HttpOnly/i);
  assert.match(setCookie, /;\s*SameSite=Lax/i);
});

test('Session-ID ändert sich beim Login (Session Fixation)', async () => {
  const ip = newIp();
  // A failed login does not create a session; check that a provided cookie is not reused
  const fake = 'lynkivo.sid=s%3Afixed.invalid';
  const res = await req('/login', { ip, cookie: fake, ...form({ password: PASSWORD }) });
  assert.ok(!res.headers.get('set-cookie').startsWith(fake));
});

test('Upload: SVG/HTML abgelehnt, keine Datei (Abnahme 6)', async () => {
  const s = await login();
  const before = uploadsList();
  for (const [name, type] of [['x.svg', 'image/svg+xml'], ['x.html', 'text/html'], ['x.png', 'text/html']]) {
    const fd = new FormData();
    fd.append('file', new File(['<svg onload="alert(1)"/>'], name, { type }));
    const res = await req('/admin/settings/upload/logo', { ...s, method: 'POST', body: fd });
    assert.equal(res.headers.get('location'), '/admin/settings?error=1', name);
  }
  assert.deepEqual(uploadsList(), before);
});

test('Upload an unbekannten Typ abgelehnt, keine Datei (Abnahme 7)', async () => {
  const s = await login();
  const before = uploadsList();
  for (const type of ['foo', '..%2F..%2Fx']) {
    const fd = new FormData();
    fd.append('file', new File([PNG], 'x.png', { type: 'image/png' }));
    const res = await req(`/admin/settings/upload/${type}`, { ...s, method: 'POST', body: fd });
    assert.equal(res.headers.get('location'), '/admin/settings?error=1', type);
  }
  assert.deepEqual(uploadsList(), before);
});

test('Logo- und Favicon-Upload funktionieren (Abnahme 8)', async () => {
  const s = await login();
  for (const [type, name, mime] of [['logo', 'logo.png', 'image/png'], ['favicon', 'fav.ico', 'image/x-icon']]) {
    const fd = new FormData();
    fd.append('file', new File([PNG], name, { type: mime }));
    const res = await req(`/admin/settings/upload/${type}`, { ...s, method: 'POST', body: fd });
    assert.equal(res.headers.get('location'), '/admin/settings?success=1', type);
  }
  const files = uploadsList();
  assert.equal(files.length, 2);
  assert.ok(files.some(f => /^logo_\d+\.png$/.test(f)));
  assert.ok(files.some(f => /^favicon_\d+\.ico$/.test(f)));
  const logo = files.find(f => f.startsWith('logo_'));
  const img = await req(`/uploads/${logo}`, { ip: newIp() });
  assert.equal(img.status, 200);
  assert.equal(img.headers.get('x-content-type-options'), 'nosniff');
  assert.match(img.headers.get('content-security-policy'), /sandbox/);
  // the settings page shows the logo
  assert.ok((await (await req('/admin/settings', s)).text()).includes(`/uploads/${logo}`));
});

test('Settings: ungültige Farbe/URL abgelehnt, gültige gespeichert', async () => {
  const s = await login();
  const bad = [{ accentColor: '#00e5ff;}body{x' }, { privacyUrl: 'javascript:alert(1)' }, { language: '"><script>' }, { theme: 'x' }];
  for (const b of bad) {
    const res = await req('/admin/settings', { ...s, ...form({ companyName: 'X', ...b }) });
    assert.equal(res.headers.get('location'), '/admin/settings?error=1', JSON.stringify(b));
  }
  const ok = await req('/admin/settings', { ...s, ...form({ companyName: '<i>Firma</i>', accentColor: '#112233', theme: 'light', language: 'en', privacyUrl: 'https://example.com/p' }) });
  assert.equal(ok.headers.get('location'), '/admin/settings?success=1');
  const html = await (await req('/admin/settings', s)).text();
  assert.ok(!html.includes('<i>Firma</i>'));
  assert.ok(html.includes('&#60;i&#62;Firma&#60;/i&#62;'));
});

test('Security-Header und CSP mit Nonce', async () => {
  const s = await login();
  const res = await req('/admin', s);
  const csp = res.headers.get('content-security-policy');
  assert.equal(res.headers.get('x-content-type-options'), 'nosniff');
  assert.equal(res.headers.get('referrer-policy'), 'strict-origin-when-cross-origin');
  const nonce = /'nonce-([^']+)'/.exec(csp)?.[1];
  assert.ok(nonce, csp);
  assert.ok((await res.text()).includes(`<script nonce="${nonce}">`));
  assert.ok(!csp.includes('unsafe-inline\'; ') || !/script-src[^;]*unsafe-inline/.test(csp));
});

test('nicht eingeloggt → Redirect auf /login', async () => {
  const res = await req('/admin', { ip: newIp() });
  assert.equal(res.headers.get('location'), '/login');
});
