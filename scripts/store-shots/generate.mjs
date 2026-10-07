#!/usr/bin/env node
// Play Store screenshots in Grittt's poster style: headline on top, the real app
// screenshot in a phone frame, rings in the accent colour behind it.
//
//   1. Put raw phone screenshots in scripts/store-shots/in/ (PNG or JPG).
//   2. List them with headlines in scripts/store-shots/shots.json.
//   3. node scripts/store-shots/generate.mjs   → scripts/store-shots/out/*.png (1080×1920)
//
// Renders with headless Chrome (already on this Mac), so real fonts and real
// images, no extra npm packages.
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const DIR = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(DIR, '../..');
const OUT = path.join(DIR, 'out');
const CHROME = '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome';
const W = 1080, H = 1920;

const shots = JSON.parse(fs.readFileSync(path.join(DIR, 'shots.json'), 'utf8'));
fs.mkdirSync(OUT, { recursive: true });

const dataUri = file => {
  const ext = path.extname(file).slice(1).toLowerCase().replace('jpg', 'jpeg');
  return `data:image/${ext};base64,${fs.readFileSync(file).toString('base64')}`;
};
const esc = s => String(s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));

const logo = dataUri(path.join(ROOT, 'assets/logo-g.png'));

function page({ headline, sub, color = '#C6F432' }, shot) {
  const rings = [260, 380, 500, 640].map((r, i) =>
    `<circle cx="540" cy="1180" r="${r}" fill="none" stroke="${color}" stroke-opacity="${0.35 - i * 0.07}" stroke-width="3"/>`).join('');
  return `<!doctype html><html><head><meta charset="utf-8">
<link href="https://fonts.googleapis.com/css2?family=Inter:wght@500;700;900&display=block" rel="stylesheet">
<style>
  html,body{margin:0;width:${W}px;height:${H}px;overflow:hidden;background:#0E0D0B;font-family:Inter,sans-serif}
  .glow{position:absolute;inset:0;background:radial-gradient(900px 900px at 540px 1180px, ${color}38, transparent 70%)}
  svg.rings{position:absolute;inset:0}
  .hatch{position:absolute;left:0;bottom:0;width:420px;height:420px;
    background:repeating-linear-gradient(135deg, rgba(247,244,236,.05) 0 3px, transparent 3px 28px)}
  .head{position:absolute;top:120px;left:80px;right:80px;color:#F7F4EC}
  .eyebrow{display:flex;align-items:center;gap:16px;font-weight:900;font-size:26px;letter-spacing:8px;color:${color}}
  .eyebrow img{width:48px;height:48px;border-radius:12px}
  h1{margin:28px 0 0;font-weight:900;font-size:92px;line-height:1.02;letter-spacing:-1px;text-transform:uppercase}
  p{margin:24px 0 0;font-weight:500;font-size:36px;line-height:1.35;color:rgba(247,244,236,.7)}
  .phone{position:absolute;left:50%;top:640px;width:640px;height:1390px;transform:translateX(-50%);
    border-radius:72px;background:#000;padding:18px;box-sizing:border-box;
    box-shadow:0 0 0 3px rgba(247,244,236,.18), 0 60px 120px rgba(0,0,0,.6)}
  .phone img{width:100%;height:100%;object-fit:cover;object-position:top;border-radius:56px;display:block}
</style></head><body>
<div class="glow"></div><div class="hatch"></div>
<svg class="rings" width="${W}" height="${H}">${rings}</svg>
<div class="head">
  <div class="eyebrow"><img src="${logo}">GRITTT</div>
  <h1>${esc(headline)}</h1>
  ${sub ? `<p>${esc(sub)}</p>` : ''}
</div>
<div class="phone"><img src="${shot}"></div>
</body></html>`;
}

for (const [i, s] of shots.entries()) {
  const src = path.join(DIR, 'in', s.file);
  if (!fs.existsSync(src)) { console.log(`skip ${s.file} (not in scripts/store-shots/in/)`); continue; }
  const html = path.join(OUT, `.${i}.html`);
  fs.writeFileSync(html, page(s, dataUri(src)));
  const png = path.join(OUT, `${String(i + 1).padStart(2, '0')}-${path.parse(s.file).name}.png`);
  execFileSync(CHROME, ['--headless=new', '--hide-scrollbars', '--force-device-scale-factor=1',
    `--window-size=${W},${H}`, '--virtual-time-budget=4000', `--screenshot=${png}`, `file://${html}`], { stdio: 'ignore' });
  fs.unlinkSync(html);
  console.log('wrote', path.relative(ROOT, png));
}
