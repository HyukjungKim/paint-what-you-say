import type { Shape } from '../shared/shapes';
import { pieceSvg } from './render';

/** 넓은 화면의 조건. wide.css에 있는 조건과 같다. */
export const WIDE = '(min-width: 700px) and (min-height: 500px)';

const rnd = (n: number) => (((Math.sin(n * 91.345 + 3.7) * 47453.5453) % 1) + 1) % 1;
const INK = '#2c3a47';

/** 색연필로 칠한 나무판. 이어 붙여도 티가 나지 않게 한 무늬 안에서 선이 끝난다. */
function planks(): string {
  const [w, h, n] = [1500, 720, 4];
  const each = h / n;
  let out = '';
  for (let k = 0; k < n; k++) {
    const top = k * each;
    out += `<rect y="${top}" width="${w}" height="${each}" fill="${['#c4d5d6', '#d0dedd', '#bccfd1', '#cbdad9'][k]}"/>`;
    for (let i = 0; i < 46; i++) {
      const s = k * 100 + i;
      const y = top + 8 + rnd(s) * (each - 16);
      const x = rnd(s + 0.3) * w * 0.8;
      const long = 90 + rnd(s + 0.6) * 330;
      const end = Math.min(w, x + long);
      const mid = (x + end) / 2;
      const bend = (rnd(s + 0.8) - 0.5) * 12;
      out += `<path d="M${x.toFixed(0)} ${y.toFixed(1)}Q${mid.toFixed(0)} ${(y + bend).toFixed(1)} ${end.toFixed(0)} ${(y + bend / 3).toFixed(1)}" stroke="${i % 3 ? '#6d8b93' : '#fff'}" stroke-opacity="${(i % 3 ? 0.12 + rnd(s + 0.1) * 0.16 : 0.4).toFixed(2)}" stroke-width="${(1.2 + rnd(s + 0.2) * 2.6).toFixed(1)}"/>`;
    }
    // 옹이
    const kx = 200 + rnd(k + 50) * (w - 400);
    const ky = top + each * (0.35 + rnd(k + 60) * 0.3);
    for (const [r, a] of [[7, 0.5], [15, 0.32], [25, 0.2]]) out += `<ellipse cx="${kx.toFixed(0)}" cy="${ky.toFixed(0)}" rx="${r * 1.9}" ry="${r}" stroke="#6d8b93" stroke-opacity="${a}" stroke-width="2.4"/>`;
    // 판과 판 사이, 판이 끝나는 자리
    const joint = 120 + rnd(k + 70) * (w - 240);
    out += `<path d="M0 ${top + 1}H${w}" stroke="#63818a" stroke-opacity=".5" stroke-width="3"/><path d="M0 ${top + 5}H${w}" stroke="#fff" stroke-opacity=".5" stroke-width="2"/>`;
    out += `<path d="M${joint} ${top}Q${joint + 3} ${top + each / 2} ${joint} ${top + each}" stroke="#63818a" stroke-opacity=".45" stroke-width="3"/>`;
    for (const side of [-16, 16]) for (const y of [26, each - 24]) out += `<circle cx="${joint + side}" cy="${top + y}" r="3.4" fill="#63818a" fill-opacity=".5"/>`;
  }
  return `<svg class="planks" width="100%" height="100%"><defs><pattern id="planks" width="${w}" height="${h}" patternUnits="userSpaceOnUse"><g fill="none" stroke-linecap="round">${out}</g></pattern></defs><rect width="100%" height="100%" fill="url(#planks)"/></svg>`;
}

const LINES = ['#a92f2b', '#b9621a', '#b98d13', '#2f7540', '#3a86ac', '#273a75', '#b95a80', '#63402a'];
const at = (x: number, y: number, turn: number, body: string) => `<g transform="translate(${x} ${y}) rotate(${turn})">${body}</g>`;

/** 가운데가 0,0이고 위를 향한 색연필 */
const pencil = (color: number, length = 380) => {
  const [t, b] = [-length / 2, length / 2];
  const line = LINES[color];
  return (
    `<path d="M-19 ${t + 62}L0 ${t}L19 ${t + 62}V${b}Q0 ${b + 7} -19 ${b}Z" fill="#f2d9b0" stroke="#a98554" stroke-width="3"/>` +
    `<path d="M-7 ${t + 23}L0 ${t}L7 ${t + 23}Q0 ${t + 27} -7 ${t + 23}Z" fill="${line}"/>` +
    `<path d="M-19 ${t + 64}Q-12 ${t + 76} -6 ${t + 64}Q0 ${t + 76} 6 ${t + 64}Q13 ${t + 76} 19 ${t + 64}V${b}Q0 ${b + 7} -19 ${b}Z" fill="url(#ink${color})" stroke="${line}" stroke-width="3.5"/>` +
    `<path d="M-6 ${t + 74}V${b}M7 ${t + 74}V${b}" stroke="${line}" stroke-opacity=".55" stroke-width="2.4" fill="none"/>` +
    `<path d="M-13 ${t + 84}V${b - 40}" stroke="#fff" stroke-opacity=".55" stroke-width="4" fill="none"/>`
  );
};
const cutout = (shape: Shape, color: number, x: number, y: number, rot: number, size: number) => pieceSvg({ shape, color, x, y, rot, size });

const shaving = (x: number, y: number, turn: number, color: number) =>
  at(x, y, turn, `<path d="M-30 4Q-24 -26 4 -26Q32 -24 32 4Q24 -6 16 4Q8 -7 0 4Q-8 -7 -15 4Q-22 -5 -30 4Z" fill="#f2d9b0" stroke="#a98554" stroke-width="2.6"/><path d="M-30 4Q-22 -5 -15 4Q-8 -7 0 4Q8 -7 16 4Q24 -6 32 4" fill="none" stroke="${LINES[color]}" stroke-width="5"/>`);

const PROPS: Record<string, [number, number, string]> = {
  pencils: [520, 470, at(170, 240, 24, pencil(0)) + at(262, 250, 8, pencil(2, 330)) + at(352, 262, 31, pencil(3, 300))],
  // 귀퉁이가 접힌 연습장
  doodle: [
    420,
    500,
    `<path d="M22 24L392 14L402 420L338 486L30 480Z" fill="#fbfcfa" stroke="#b7c4c6" stroke-width="3"/><path d="M402 420L336 424L338 486Z" fill="#dfe7e6" stroke="#b7c4c6" stroke-width="3"/>` +
      `<g fill="none" stroke-linecap="round" stroke-linejoin="round" stroke-width="7"><path d="M92 330V214L176 142L262 210V326Z" stroke="#c92f27"/><path d="M150 328V262H200V328" stroke="${INK}"/><path d="M60 334Q180 322 352 336" stroke="#2f7540"/><circle cx="318" cy="92" r="28" stroke="#e08a1e"/><path d="M318 46V32M318 138V152M272 92H258M364 92H376M286 60L276 50M350 60L360 50M286 124L276 134M350 124L360 134" stroke="#e08a1e"/><path d="M306 330V268M306 268Q270 256 282 226Q306 196 332 226Q344 258 306 268" stroke="#3b5299"/><path d="M70 400Q90 380 110 400T150 400T190 400T230 400" stroke="#3a86ac"/></g>`,
  ],
  mug: [
    340,
    300,
    `<path d="M236 118Q322 92 324 152Q322 210 236 186" fill="none" stroke="#a92f2b" stroke-width="34" stroke-linecap="round"/><path d="M236 118Q322 92 324 152Q322 210 236 186" fill="none" stroke="#e2574c" stroke-width="26" stroke-linecap="round"/>` +
      `<circle cx="146" cy="152" r="126" fill="url(#ink0)" stroke="#a92f2b" stroke-width="5"/><circle cx="146" cy="152" r="104" fill="#63402a" stroke="#a92f2b" stroke-width="5"/><circle cx="146" cy="152" r="96" fill="#7d5539"/><path d="M78 176Q96 226 150 226M112 150Q122 124 152 126Q178 132 172 158Q160 182 138 172" fill="none" stroke="#5d3b26" stroke-width="7" stroke-linecap="round" stroke-opacity=".55"/><path d="M92 128Q112 92 156 92M196 196Q180 214 152 216" fill="none" stroke="#e9cfa8" stroke-width="8" stroke-linecap="round" stroke-opacity=".8"/>`,
  ],
  ruler: [
    120,
    760,
    `<path d="M14 14L104 12L107 746L12 748Z" fill="url(#ink2)" stroke="#b98d13" stroke-width="4"/><path d="${Array.from({ length: 35 }, (_, i) => `M106 ${34 + i * 20.4}h-${i % 5 ? 20 : 40}`).join('')}" stroke="#63402a" stroke-width="3.5" stroke-linecap="round"/><circle cx="40" cy="712" r="12" fill="#c4d5d6" stroke="#b98d13" stroke-width="4"/>`,
  ],
  eraser: [
    280,
    170,
    at(140, 86, -14, `<path d="M-112 -46Q-122 0 -110 48H-30V-46Z" fill="url(#ink6)" stroke="#b95a80" stroke-width="4"/><path d="M-34 -50H104Q114 0 106 52H-34Z" fill="url(#ink5)" stroke="#273a75" stroke-width="4"/><path d="M-34 -14H110M-34 18H110" stroke="#fbfcfa" stroke-width="9"/>`),
  ],
  sharpener: [
    360,
    300,
    at(150, 170, 18, `<path d="M-74 -54L74 -42V44L-74 56Q-58 0 -74 -54Z" fill="url(#ink4)" stroke="#3a86ac" stroke-width="5"/><path d="M-46 -28L58 -20V20L-46 26Z" fill="#e4eaeb" stroke="#63818a" stroke-width="4"/><circle cx="8" cy="0" r="9" fill="#9fb2b7" stroke="#63818a" stroke-width="3.5"/><path d="M2 -5L14 5" stroke="${INK}" stroke-width="3"/>`) +
      shaving(270, 112, 24, 0) + shaving(302, 208, 130, 5) + shaving(222, 262, -30, 3) + shaving(72, 60, -60, 1),
  ],
  tape: [
    260,
    260,
    `<path d="M128 236Q190 238 246 224L250 252Q190 262 128 244Z" fill="#ecd9a8" stroke="#b98d13" stroke-width="3"/><circle cx="126" cy="126" r="108" fill="#f0dfb4" stroke="#b98d13" stroke-width="4.5"/><circle cx="126" cy="126" r="92" fill="none" stroke="#b98d13" stroke-opacity=".45" stroke-width="3"/><circle cx="126" cy="126" r="80" fill="none" stroke="#b98d13" stroke-opacity=".35" stroke-width="3"/><circle cx="126" cy="126" r="62" fill="#a9bec1" stroke="#b98d13" stroke-width="5"/><circle cx="126" cy="126" r="53" fill="none" stroke="#fff" stroke-opacity=".5" stroke-width="4"/>`,
  ],
  scraps: [430, 330, cutout('star', 2, 110, 116, 12, 2) + cutout('half', 6, 300, 92, -20, 1) + cutout('triangle', 3, 236, 236, 28, 1) + cutout('drop', 4, 372, 226, 60, 0) + cutout('circle', 1, 92, 266, 0, 0)],
};

const scene = () =>
  planks() + Object.entries(PROPS).map(([name, [w, h, body]]) => `<svg class="prop ${name}" viewBox="0 0 ${w} ${h}">${body}</svg>`).join('');

/** 넓은 화면에서만 책상을 깐다. 폰에는 요소 자체가 생기지 않는다. */
export function desk(): void {
  const wide = matchMedia(WIDE);
  const el = document.createElement('div');
  el.id = 'desk';
  el.setAttribute('aria-hidden', 'true');
  const sync = () => {
    if (!wide.matches) return el.remove();
    el.innerHTML ||= scene();
    document.body.insertBefore(el, document.body.firstChild);
  };
  wide.addEventListener('change', sync);
  sync();
}
