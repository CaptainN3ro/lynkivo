import { test } from 'node:test';
import assert from 'node:assert/strict';
import { esc, jsStr, isValidSlug, isHexColor, isHttpUrl, safeEqual, hasLink, isAllowedUpload } from '../security.js';

test('esc maskiert HTML-Sonderzeichen', () => {
  assert.equal(esc(`<b a="1" b='2'>&\`</b>`), '&#60;b a=&#34;1&#34; b=&#39;2&#39;&#62;&#38;&#96;&#60;/b&#62;');
  assert.equal(esc(null), '');
  assert.equal(esc(undefined), '');
  assert.equal(esc(42), '42');
});

test('jsStr erzeugt ein sicheres JS-String-Literal', () => {
  assert.equal(jsStr(`');alert(1)//`), `"');alert(1)//"`);
  assert.equal(jsStr('</script><script>'), '"\\u003c/script>\\u003cscript>"');
  assert.equal(jsStr('a\u2028b'), '"a\\u2028b"');
  assert.equal(eval(jsStr(`x"\\'y`)), `x"\\'y`);
});

test('Slug-Validierung', () => {
  for (const ok of ['abc', 'A-b_9', 'x'.repeat(64)]) assert.equal(isValidSlug(ok), true, ok);
  for (const bad of ['', 'x'.repeat(65), '<script>', 'a b', 'ä', 'a/b', '__proto__', 'constructor', 'prototype', null, 5]) {
    assert.equal(isValidSlug(bad), false, String(bad));
  }
});

test('Hex-Farbe', () => {
  assert.equal(isHexColor('#00e5ff'), true);
  assert.equal(isHexColor('#00E5FF'), true);
  for (const bad of ['00e5ff', '#fff', 'red', '#00e5ff;}body{', '#00e5ffzz', null]) assert.equal(isHexColor(bad), false, String(bad));
});

test('nur http(s)-URLs', () => {
  assert.equal(isHttpUrl('https://example.com/a?b=1'), true);
  assert.equal(isHttpUrl('http://example.com'), true);
  for (const bad of ['javascript:alert(1)', 'JAVASCRIPT:alert(1)', 'data:text/html,x', '/relative', 'example.com', '', ' ', null, ['https://x']]) {
    assert.equal(isHttpUrl(bad), false, String(bad));
  }
});

test('safeEqual', () => {
  assert.equal(safeEqual('geheim', 'geheim'), true);
  assert.equal(safeEqual('geheim', 'geheim2'), false);
  assert.equal(safeEqual(undefined, 'geheim'), false);
});

test('hasLink ignoriert Prototyp-Eigenschaften', () => {
  const links = Object.assign(Object.create(null), { a: {} });
  assert.equal(hasLink(links, 'a'), true);
  assert.equal(hasLink(links, '__proto__'), false);
  assert.equal(hasLink({}, 'constructor'), false);
  assert.equal(hasLink({}, 'toString'), false);
});

test('Upload-Filter', () => {
  assert.equal(isAllowedUpload('logo.PNG', 'image/png'), true);
  assert.equal(isAllowedUpload('a.jpeg', 'image/jpeg'), true);
  assert.equal(isAllowedUpload('fav.ico', 'image/x-icon'), true);
  assert.equal(isAllowedUpload('a.svg', 'image/svg+xml'), false);
  assert.equal(isAllowedUpload('a.html', 'text/html'), false);
  assert.equal(isAllowedUpload('a.png', 'text/html'), false);
  assert.equal(isAllowedUpload('a.png.html', 'image/png'), false);
  assert.equal(isAllowedUpload('noext', 'image/png'), false);
});
