#!/usr/bin/env node
// House rules, enforced:
//   styles.css  colours, type sizes, line heights, spacing, radii and layers
//               come from the tokens in :root, never from a literal
//   app.js      limits and durations are named constants; no literal colours,
//               no bare numbers handed to timers
// Exits 1 and lists every offence. Run it before committing a change to either file.
import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { ROOT } from './lib.mjs';

const problems = [];
const css = await readFile(path.join(ROOT, 'styles.css'), 'utf8');
const js = await readFile(path.join(ROOT, 'app.js'), 'utf8');

// Properties whose values must be tokens.
const TOKEN_ONLY = /^(color|background(-color)?|border(-(top|right|bottom|left|block|inline))?(-color)?|outline(-offset)?|box-shadow|font(-size|-weight|-family)?|line-height|letter-spacing|margin(-[a-z-]+)?|padding(-[a-z-]+)?|gap|row-gap|column-gap|border-radius|z-index|top|right|bottom|left|inset|width|height|min-height|max-width|min-width|flex|grid-template-columns|contain-intrinsic-size|text-underline-offset|text-decoration-thickness|stroke-width|opacity|transition|animation)$/;
// What may still appear once var(...) is taken out: keywords, 0, percentages, fr units, unitless 1.
const ALLOWED = /^(0|1|2|3|-1|50%|100%|200%|-200%|14%|86%|-50%|-75%|1fr|1\.1fr|1\.4fr|1lh|100vh|100svh|45deg|90deg)$/;

const body = css.replace(/\/\*[\s\S]*?\*\//g, '');
const rootEnd = body.indexOf('}', body.indexOf(':root')) + 1; // the token block itself may hold literals
let line = body.slice(0, rootEnd).split('\n').length;
for (const rule of body.slice(rootEnd).split('}')) {
  const [selector, declarations = ''] = rule.split('{').slice(-2);
  const tokenOverride = /:root/.test(rule); // media queries re-pointing tokens at other tokens
  for (const decl of declarations.split(';')) {
    const at = decl.indexOf(':');
    if (at < 0) continue;
    const prop = decl.slice(0, at).trim(), value = decl.slice(at + 1).trim();
    const where = `styles.css ~line ${line}: ${selector.trim().split('\n').pop().slice(0, 50)} { ${prop}: ${value.slice(0, 60)} }`;
    if (/#[0-9a-f]{3,8}\b|rgba?\(|hsla?\(/i.test(value)) problems.push(`literal colour · ${where}`);
    if (!(TOKEN_ONLY.test(prop) || (tokenOverride && prop.startsWith('--')))) continue;
    const rest = value.replace(/var\(--[a-z0-9-]+\)/g, '').replace(/!important/g, '');
    for (const word of rest.split(/[\s,()/*+]+/)) {
      if (/\d/.test(word) && !ALLOWED.test(word)) problems.push(`literal "${word}" · ${where}`);
    }
  }
  line += rule.split('\n').length - 1;
}

js.split('\n').forEach((text, i) => {
  const where = `app.js line ${i + 1}: ${text.trim().slice(0, 90)}`;
  if (/#[0-9a-f]{3,8}\b(?![a-z])/i.test(text.replace(/0x[0-9a-f]+/gi, '')) && !/&#|href|#\$\{/.test(text)) problems.push(`literal colour · ${where}`);
  if (/set(Timeout|Interval)\([^)]*,\s*[1-9]\d*\s*\)/.test(text)) problems.push(`bare number passed to a timer · ${where}`);
  if (/\.slice\(\s*0\s*,\s*[1-9]\d*\s*\)/.test(text)) problems.push(`bare page size · ${where}`);
  if (/font-size|\d(px|rem|rpx)\b/.test(text) && !/`[^`]*\$\{[^`]*\}(px|rem)|\bPX\b|Px\b|px\)`|px,/.test(text)) problems.push(`literal size · ${where}`);
});

if (problems.length) {
  console.error(problems.join('\n'));
  console.error(`\n${problems.length} problem(s)`);
  process.exit(1);
}
console.error('styles.css and app.js follow the token and constant rules');
