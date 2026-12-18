// ── Security helpers: escaping and input validation ──────────────────────────
import { createHash, timingSafeEqual } from 'crypto';

// Escape a value for HTML text and quoted attribute values.
export const esc = s => String(s ?? '').replace(/[&<>"'`]/g, c => `&#${c.charCodeAt(0)};`);

// Encode a value as a JavaScript string literal for use inside a <script> block.
// JSON.stringify handles quotes and backslashes; < and the JS line separators
// are masked so the value can never close the script tag.
export const jsStr = s => JSON.stringify(String(s ?? ''))
  .replace(/</g, '\\u003c')
  .replace(/\u2028/g, '\\u2028')
  .replace(/\u2029/g, '\\u2029');

// Slugs: letters, digits, _ and -, 1–64 characters.
export const SLUG_RE = /^[a-zA-Z0-9_-]{1,64}$/;
const FORBIDDEN_SLUGS = new Set(['__proto__', 'constructor', 'prototype']);
export function isValidSlug(slug) {
  return typeof slug === 'string' && SLUG_RE.test(slug) && !FORBIDDEN_SLUGS.has(slug);
}

// Accent color: 6-digit hex (colors.js parses exactly #rrggbb).
export const isHexColor = c => typeof c === 'string' && /^#[0-9a-fA-F]{6}$/.test(c);

// Absolute http(s) URL only (no javascript:, data:, relative paths).
export function isHttpUrl(u) {
  if (typeof u !== 'string' || !u.trim()) return false;
  try {
    const url = new URL(u.trim());
    return url.protocol === 'http:' || url.protocol === 'https:';
  } catch { return false; }
}

export const THEMES = ['dark', 'light'];

// Constant-time string comparison via SHA-256 digests (equal length).
export function safeEqual(a, b) {
  const da = createHash('sha256').update(String(a ?? '')).digest();
  const db = createHash('sha256').update(String(b ?? '')).digest();
  return timingSafeEqual(da, db);
}

// Own-property lookup that never returns prototype members.
export const hasLink = (links, slug) => typeof slug === 'string' && Object.hasOwn(links, slug);

// Uploads: allowed extensions and MIME types per extension. No SVG, no HTML.
export const UPLOAD_TYPES = ['logo', 'favicon'];
export const UPLOAD_EXT_MIME = {
  '.png':  ['image/png'],
  '.jpg':  ['image/jpeg'],
  '.jpeg': ['image/jpeg'],
  '.webp': ['image/webp'],
  '.ico':  ['image/x-icon', 'image/vnd.microsoft.icon'],
};
export function isAllowedUpload(originalname, mimetype) {
  const m = /\.[^.]+$/.exec(String(originalname || '').toLowerCase());
  const ext = m ? m[0] : '';
  return Object.hasOwn(UPLOAD_EXT_MIME, ext) && UPLOAD_EXT_MIME[ext].includes(String(mimetype || '').toLowerCase());
}
