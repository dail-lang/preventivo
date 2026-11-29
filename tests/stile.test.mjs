import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const html = readFileSync(new URL('../index.html', import.meta.url), 'utf8');
const css = html.slice(html.indexOf('<style>'), html.indexOf('</style>'));

test('il testo segue la grandezza scelta nell\'iPhone: -apple-system-body viene DOPO ogni font-size sulla radice', () => {
  const sup = css.indexOf('@supports (font: -apple-system-body)');
  assert.ok(sup > 0, 'manca la regola -apple-system-body');
  const reg = /(^|\n)html\s*\{[^}]*font-size/g; let m, ultimo = -1;
  while ((m = reg.exec(css))) ultimo = m.index;
  assert.ok(ultimo >= 0 && ultimo < sup, 'una regola html { font-size } dopo @supports la annullerebbe');
});
test('niente caratteri non più usati (Inter, Plex) da scaricare', () => {
  assert.ok(!/inter-latin|ibm-plex/.test(html), 'index.html');
  assert.ok(!/inter-latin|ibm-plex/.test(readFileSync(new URL('../sw.js', import.meta.url), 'utf8')), 'sw.js');
});
test('i campi non fanno zoomare l\'iPhone: mai sotto 16px', () => {
  assert.match(css, /\.in \{[^}]*font-size: max\(16px, 1rem\)/);
  for (const m of css.matchAll(/([^{}\n]*\.in(?![\w-])[^{}\n]*)\{[^}]*font-size: ([^;]+);/g)) assert.match(m[2], /max\(16px/, m[1].trim());
});
