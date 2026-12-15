// Checks the palette in css/style.css: every text colour meets WCAG AA on every surface it is used
// on, no colour outside the palette appears, the attention colour stays reserved, the old colours are
// gone, and js/charts.js builds its canvas colour scales from the same palette.
// Written with an SI tool (Claude) and reviewed by the team.
'use strict';
const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');
const charts = require('../js/charts.js');

const css = fs.readFileSync(path.join(__dirname, '..', 'css', 'style.css'), 'utf8');

function block(selector) {
  const i = css.indexOf(selector + ' {');
  assert.ok(i >= 0, selector + ' block exists');
  const body = css.slice(i, css.indexOf('}', i));
  const vars = {};
  for (const m of body.matchAll(/--([\w-]+):\s*([^;]+);/g)) vars[m[1]] = m[2].trim();
  return vars;
}
const ROOT = block(':root');

function rgba(v) {
  let m = /^#([0-9a-f]{6})$/i.exec(v);
  if (m) return [0, 2, 4].map((i) => parseInt(m[1].slice(i, i + 2), 16)).concat(1);
  m = /^rgba\((\d+),\s*(\d+),\s*(\d+),\s*([\d.]+)\)$/.exec(v);
  assert.ok(m, 'colour value parses: ' + v);
  return [+m[1], +m[2], +m[3], +m[4]];
}
function resolve(P, name) {
  let v = P[name];
  assert.ok(v, '--' + name + ' is defined');
  const m = /^var\(--([\w-]+)\)$/.exec(v);
  return m ? resolve(P, m[1]) : v;
}
// A colour on top of a background (translucent colours are blended first).
function over(P, name, bgName) {
  const c = rgba(resolve(P, name));
  if (c[3] === 1) return c;
  const b = rgba(resolve(P, bgName));
  return [0, 1, 2].map((i) => c[i] * c[3] + b[i] * (1 - c[3])).concat(1);
}
function lum(c) {
  const f = c.slice(0, 3).map((v) => { v /= 255; return v <= 0.03928 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4); });
  return 0.2126 * f[0] + 0.7152 * f[1] + 0.0722 * f[2];
}
function ratio(a, b) { const x = lum(a), y = lum(b); return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05); }

const TEXT = 4.5, MARK = 3;
// Surfaces: the ivory ground, the white card, the sand of the Step 2 band (--line), the chart tone,
// and ink under the button, the pressed pill and the Step 2 card.
const SURFACES = ['ground', 'panel'];
// [foreground, backgrounds, minimum, what uses it]
const PAIRS = [
  ['ink', [...SURFACES, 'line', 'tone'], TEXT, 'body text, headings, values'],
  ['quiet', [...SURFACES, 'line', 'tone'], TEXT, 'secondary text, labels, In range and No data words, tick labels'],
  ['accent', [...SURFACES, 'line'], TEXT, 'links, step labels, the eyebrows, the notice, "See the readings"'],
  ['attn', [...SURFACES, 'tone'], TEXT, 'Watch and Report words and marks, threshold labels, the attention headline'],
  ['on-ink', ['ink', 'accent'], TEXT, 'text on the primary button, a pressed pill, the Step 2 card, and their hover'],
  ['on-ink-quiet', ['ink', 'accent'], TEXT, 'secondary text on the Step 2 card, and its hover'],
  ['line-2', SURFACES, 1.5, 'hairlines: frame, axes, ruler ticks, pill borders (decorative structure)'],
  ['blue', ['panel'], MARK, 'the dots of a loss in the change view']
];

test('every text colour meets WCAG AA on every surface it is used on', () => {
  const rows = [];
  for (const [fg, bgs, min, use] of PAIRS) {
    for (const bg of bgs) {
      const base = over(ROOT, bg, 'ground');
      const r = ratio(over(ROOT, fg, bg), base);
      rows.push(fg + ' on ' + bg + ': ' + r.toFixed(2) + ' (min ' + min + ')');
      assert.ok(r >= min, '--' + fg + ' on --' + bg + ' is ' + r.toFixed(2) + ':1, needs ' + min + ':1 (' + use + ')');
    }
  }
  console.log('# ' + rows.join('\n# '));
});

const RULES = css.replace(/\/\*[\s\S]*?\*\//g, '').split('}').map((r) => r.split('{')).filter((r) => r[1]);

test('a block, button or pill filled with ink always sets --on-ink text on it', () => {
  let n = 0;
  for (const [sel, body] of RULES) {
    if (!/(^|[\s;])background:\s*var\(--ink\)/.test(body)) continue;
    assert.match(body, /(^|[\s;])color:\s*var\(--on-ink\)/, sel.trim() + ' puts text on ink without --on-ink');
    n++;
  }
  assert.ok(n >= 4, 'the primary button, a pressed pill, the current step and the Step 2 card');
});

test('the scheme uses the exact values of the palette and the tokens of the rule', () => {
  assert.deepStrictEqual(['ground', 'panel', 'ink', 'on-ink', 'quiet', 'accent', 'attn', 'blue', 'line'].map((k) => ROOT[k].toUpperCase()),
    ['#F8F5F2', '#FFFFFF', '#191919', '#FFFFFF', '#5E5E5E', '#5A3E3A', '#B23F1F', '#026CA0', '#E6E0D8']);
  assert.strictEqual(ROOT.maxw, '1200px');
  assert.match(ROOT['font-serif'], /^"Instrument Serif", Georgia, /);
  assert.match(ROOT['font-sans'], /^system-ui, -apple-system, "Segoe UI", Roboto, "Helvetica Neue", Arial, sans-serif$/);
  assert.match(ROOT['font-mono'], /^ui-monospace, "SF Mono", SFMono-Regular, Menlo, Consolas, monospace$/);
});

test('no colour outside the palette: hex values only in :root, and only white at an opacity elsewhere', () => {
  for (const [sel, body] of RULES) {
    if (sel.trim() !== ':root') assert.doesNotMatch(body, /#[0-9a-f]{3,8}\b/i, 'colour outside the palette in ' + sel.trim());
    for (const m of body.matchAll(/rgba?\(([^)]+)\)/g)) assert.match(m[1], /^255, 255, 255, /, 'colour outside the palette: ' + m[0]);
    assert.doesNotMatch(body, /\b(hsl|oklch|lab|lch|color-mix)\(/);
  }
});

test('the attention colour is reserved for Watch, Report and the attention headline; blue for a loss', () => {
  for (const [sel, body] of RULES) {
    if (/var\(--attn\)/.test(body)) assert.match(sel.trim(), /st-amber|st-red|key-watch|key-report|headline-attn/, 'attention colour used in ' + sel.trim());
    if (/var\(--blue\)/.test(body)) assert.strictEqual(sel.trim(), '.lg-blue');
  }
});

test('the old status and badge colours are gone', () => {
  assert.doesNotMatch(css, /--(green|amber|red|attention|surface|muted|night|on-blue)\b/);
  assert.doesNotMatch(css.replace(/--map-[\w-]+:[^;]+;/g, ''), /#5ec8e5|#5bd38f|#f3c14f|#ff7d6e|#0a1120|#126b33|#8a5800|#b42318|#1B2C37|#2E4859|#08141B|#06283C|#02070A|#EAF2F7|#8FA3B1|#0297DE|#FC734D|#0B1013/i);
});

test('every palette variable is used', () => {
  for (const name of Object.keys(ROOT)) {
    if (/^(gutter|nav-h|bar-h|plate-w|plate-h|map-)/.test(name)) continue;
    assert.ok(css.includes('var(--' + name + ')'), '--' + name + ' is used');
  }
});

test('canvas colour scales come from the palette', () => {
  for (const [mode, P] of [['page', ROOT]]) {
    const heat = charts.parseStops(P['map-heat']), div = charts.parseStops(P['map-diverging']);
    assert.ok(heat && div, mode + ': --map-heat and --map-diverging parse');
    const hex = (c) => '#' + c.map((v) => v.toString(16).padStart(2, '0')).join('').toUpperCase();
    // heat: black - data blue - white, rising in lightness.
    assert.strictEqual(hex(heat[2]), P.blue.toUpperCase(), mode + ': heat passes through the data blue');
    for (let i = 1; i < heat.length; i++) assert.ok(lum(heat[i]) > lum(heat[i - 1]), mode + ': heat rises in lightness');
    // diverging: data blue at the negative side, rust at the positive side, light neutral centre.
    assert.strictEqual(hex(div[1]), P.blue.toUpperCase());
    assert.strictEqual(hex(div[3]), P.attn.toUpperCase());
    assert.ok(lum(div[2]) > lum(div[1]) && lum(div[2]) > lum(div[3]), mode + ': diverging centre is the lightest');
  }
  // The Node fallback equals the page palette.
  assert.deepStrictEqual(charts.colormap('heat', 0.5), charts.parseStops(ROOT['map-heat'])[2]);
  assert.deepStrictEqual(charts.colormap('diverging', 1), charts.parseStops(ROOT['map-diverging'])[4]);
});

// The look: no shadows, no gradients, no italics; one web font, for the large headings, served from
// this site (the CSP allows no other) and preloaded.
test('no shadows, gradients or italics; one font file, served from fonts/, for the large headings only', () => {
  const rules = css.replace(/\/\*[\s\S]*?\*\//g, '');
  assert.doesNotMatch(rules, /box-shadow|text-shadow|drop-shadow|gradient\(|Garamond|font-style:\s*italic/);
  assert.match(rules, /body \{[^}]*font-family: var\(--font-sans\)/);
  const serif = RULES.filter(([, body]) => /font-family: var\(--font-serif\)/.test(body)).map(([sel]) => sel.trim());
  assert.deepStrictEqual(serif, ['.hero-title', '.sec-title', '.headline']);
  const files = [...rules.matchAll(/url\("([^"]+)"\)/g)].map((m) => m[1]);
  assert.deepStrictEqual(files, ['../fonts/instrument-serif-latin-400-normal.woff2']);
  assert.ok(fs.existsSync(path.join(__dirname, '..', 'css', files[0])));
  const html = fs.readFileSync(path.join(__dirname, '..', 'index.html'), 'utf8');
  assert.match(html, /<link rel="preload" href="fonts\/instrument-serif-latin-400-normal\.woff2" as="font" type="font\/woff2" crossorigin>/);
  assert.match(html, /font-src 'self'/);
  assert.deepStrictEqual(charts.hexRgb(ROOT.ink), [25, 25, 25]);
});
