import { test } from 'node:test';
import assert from 'node:assert/strict';
import { parseOpenSSLVersion, isOpenSSLSufficient, checkOpenSSL } from '../runtime-check.js';

test('parst OpenSSL-Versionen inkl. Suffix', () => {
  assert.deepEqual(parseOpenSSLVersion('3.0.7+quic'), [3, 0, 7]);
  assert.deepEqual(parseOpenSSLVersion('3.5.0'), [3, 5, 0]);
  assert.equal(parseOpenSSLVersion(''), null);
  assert.equal(parseOpenSSLVersion(undefined), null);
});

test('Mindestversion 3.5', () => {
  assert.equal(isOpenSSLSufficient('3.0.7+quic'), false);
  assert.equal(isOpenSSLSufficient('3.4.9'), false);
  assert.equal(isOpenSSLSufficient('3.5.0'), true);
  assert.equal(isOpenSSLSufficient('3.10.1'), true);
  assert.equal(isOpenSSLSufficient('4.0.0'), true);
  assert.equal(isOpenSSLSufficient('1.1.1w'), false);
  assert.equal(isOpenSSLSufficient('garbage'), false);
});

test('altes OpenSSL ohne Post-Quanten-Nutzung: nur Warnung, kein Abbruch', () => {
  const r = checkOpenSSL('3.0.7', { usesPostQuantum: false });
  assert.equal(r.ok, true);
  assert.equal(r.level, 'warn');
  assert.match(r.message, /3\.5/);
});

test('altes OpenSSL mit Post-Quanten-Nutzung: Abbruch', () => {
  const r = checkOpenSSL('3.0.7', { usesPostQuantum: true });
  assert.equal(r.ok, false);
  assert.equal(r.level, 'fatal');
});

test('aktuelles OpenSSL: ok', () => {
  assert.equal(checkOpenSSL('3.5.1', { usesPostQuantum: true }).level, 'ok');
});
