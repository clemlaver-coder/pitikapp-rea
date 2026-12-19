import sharp from 'sharp';
import fs from 'node:fs';
import path from 'node:path';

const RES = path.resolve('android/app/src/main/res');

function gauge(color, cx = 256, cy = 268, r = 118, needle = true) {
  const l = cx - r;
  const rr = cx + r;
  const arc = `<path d="M ${l} ${cy} A ${r} ${r} 0 1 1 ${rr} ${cy}" fill="none" stroke="${color}" stroke-width="28" stroke-linecap="round"/>`;
  const ticks = `
    <line x1="${cx - 74}" y1="${cy - 74}" x2="${cx - 56}" y2="${cy - 56}" stroke="${color}" stroke-width="14" stroke-linecap="round" opacity="0.7"/>
    <line x1="${cx + 74}" y1="${cy - 74}" x2="${cx + 56}" y2="${cy - 56}" stroke="${color}" stroke-width="14" stroke-linecap="round" opacity="0.7"/>`;
  const needleSvg = needle
    ? `<line x1="${cx}" y1="${cy}" x2="${cx + 52}" y2="${cy - 76}" stroke="${color}" stroke-width="22" stroke-linecap="round"/>
       <circle cx="${cx}" cy="${cy}" r="24" fill="${color}"/>`
    : '';
  return arc + ticks + needleSvg;
}

function fullIcon(round) {
  const shape = round
    ? `<circle cx="256" cy="256" r="256" fill="url(#g)"/>`
    : `<rect width="512" height="512" rx="116" fill="url(#g)"/>`;
  return `<svg xmlns="http://www.w3.org/2000/svg" width="512" height="512" viewBox="0 0 512 512">
    <defs>
      <linearGradient id="g" x1="0" y1="0" x2="1" y2="1">
        <stop offset="0" stop-color="#4f8cff"/>
        <stop offset="1" stop-color="#8a5cff"/>
      </linearGradient>
    </defs>
    ${shape}
    <g transform="translate(0, 16)">${gauge('#ffffff')}</g>
  </svg>`;
}

function foreground() {
  // Adaptive foreground: 108dp canvas, content kept in the central 66dp safe zone
  return `<svg xmlns="http://www.w3.org/2000/svg" width="512" height="512" viewBox="0 0 512 512">
    <g transform="translate(256,256) scale(0.62) translate(-256,-256) translate(0,-4)">${gauge('#ffffff', 256, 268, 120)}</g>
  </svg>`;
}

async function render(svg, size, out) {
  await sharp(Buffer.from(svg)).resize(size, size).png().toFile(out);
}

const densities = { mdpi: 1, hdpi: 1.5, xhdpi: 2, xxhdpi: 3, xxxhdpi: 4 };
const fullSvg = fullIcon(false);
const roundSvg = fullIcon(true);
const fgSvg = foreground();

for (const [d, k] of Object.entries(densities)) {
  const dir = path.join(RES, `mipmap-${d}`);
  fs.mkdirSync(dir, { recursive: true });
  await render(fullSvg, Math.round(48 * k), path.join(dir, 'ic_launcher.png'));
  await render(roundSvg, Math.round(48 * k), path.join(dir, 'ic_launcher_round.png'));
  await render(fgSvg, Math.round(108 * k), path.join(dir, 'ic_launcher_foreground.png'));
}
console.log('icons written');
