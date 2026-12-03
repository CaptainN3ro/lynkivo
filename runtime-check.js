// ── Runtime check: OpenSSL version ────────────────────────────────────────────
// Post-quantum algorithms (ML-KEM, ML-DSA) need OpenSSL >= 3.5.
// Lynkivo itself uses neither, so an older OpenSSL only produces a warning.
// Set usesPostQuantum = true once ML-KEM/ML-DSA is used: then startup aborts.

export const MIN_OPENSSL = [3, 5];

export function parseOpenSSLVersion(raw) {
  const m = /^(\d+)\.(\d+)(?:\.(\d+))?/.exec(String(raw || ''));
  return m ? [Number(m[1]), Number(m[2]), Number(m[3] || 0)] : null;
}

export function isOpenSSLSufficient(raw, min = MIN_OPENSSL) {
  const v = parseOpenSSLVersion(raw);
  if (!v) return false;
  if (v[0] !== min[0]) return v[0] > min[0];
  return v[1] >= min[1];
}

// Returns { ok, level: 'ok' | 'warn' | 'fatal', message }
export function checkOpenSSL(raw = process.versions.openssl, { usesPostQuantum = false } = {}) {
  if (isOpenSSLSufficient(raw)) {
    return { ok: true, level: 'ok', message: `OpenSSL ${raw}` };
  }
  const message = `OpenSSL ${raw || 'unbekannt'} ist älter als ${MIN_OPENSSL.join('.')} — Post-Quanten-Verfahren (ML-KEM, ML-DSA) sind nicht verfügbar.`;
  return usesPostQuantum
    ? { ok: false, level: 'fatal', message }
    : { ok: true, level: 'warn', message };
}
