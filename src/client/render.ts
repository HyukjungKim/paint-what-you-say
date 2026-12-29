import { COLORS, H, W, outline, type Piece, type Point } from '../shared/shapes';

const f = (n: number) => n.toFixed(1);
const toPath = (points: Point[]) => `M${points.map(([x, y]) => `${f(x)} ${f(y)}`).join('L')}Z`;

/** 색연필로 비스듬히 칠한 결. 색마다 하나씩 만든다. */
export const inkDefs = (id = 'ink') =>
  `<defs>${COLORS.map(
    ({ fill, line }, i) =>
      `<pattern id="${id}${i}" width="46" height="38" patternUnits="userSpaceOnUse" patternTransform="rotate(${-38 + (i % 3) * 9})">` +
      `<rect width="46" height="38" fill="${fill}"/>` +
      `<path d="M0 4Q12 1 23 5T46 4M0 16Q10 19 22 15T46 16M0 28Q14 25 25 29T46 28" fill="none" stroke="#fff" stroke-opacity=".3" stroke-width="3.4"/>` +
      `<path d="M0 10Q11 13 24 9T46 10M0 22Q13 19 21 23T46 22M0 34Q9 36 23 33T46 34" fill="none" stroke="${line}" stroke-opacity=".28" stroke-width="2.6"/>` +
      `</pattern>`,
  ).join('')}</defs>`;

/** 손으로 그은 것처럼 윤곽선을 조금 흔든다. */
function wobble(points: Point[], phase: number, amount: number): Point[] {
  const out: Point[] = [];
  let along = phase * 40;
  points.forEach(([ax, ay], i) => {
    const [bx, by] = points[(i + 1) % points.length];
    const length = Math.hypot(bx - ax, by - ay);
    const steps = Math.max(1, Math.round(length / 34));
    for (let s = 0; s < steps; s++) {
      const t = s / steps;
      const d = along + length * t;
      out.push([ax + (bx - ax) * t + Math.sin(d / 23 + phase) * amount, ay + (by - ay) * t + Math.cos(d / 29 + phase * 2) * amount]);
    }
    along += length;
  });
  return out;
}

export function pieceSvg(piece: Piece, id = 'ink'): string {
  const points = outline(piece);
  const { line } = COLORS[piece.color];
  const stroke = `fill="none" stroke="${line}" stroke-linejoin="round"`;
  return (
    `<path d="${toPath(points)}" fill="url(#${id}${piece.color})"/>` +
    `<path d="${toPath(wobble(points, 1, 1.6))}" ${stroke} stroke-width="5" stroke-opacity=".85"/>` +
    `<path d="${toPath(wobble(points, 4, 3))}" ${stroke} stroke-width="2.4" stroke-opacity=".6"/>`
  );
}

export const piecesSvg = (pieces: Piece[], id = 'ink') => pieces.map((p) => pieceSvg(p, id)).join('');

/** 양쪽 화면에 똑같이 있는 옅은 눈금. 자리를 말로 설명할 때 기준이 된다. */
export const guides = `<g class="guides" stroke="#8ba3ad" stroke-opacity=".34" stroke-width="2" stroke-dasharray="2 14" stroke-linecap="round"><path d="M${W / 2} 0V${H}M0 ${H / 2}H${W}"/><path d="M${W / 4} 0V${H}M${(W * 3) / 4} 0V${H}M0 ${H / 4}H${W}M0 ${(H * 3) / 4}H${W}" stroke-opacity=".2"/></g>`;

/** 어긋난 조각 둘레에 색연필로 친 동그라미 */
export function ring(piece: Piece): string {
  const points = outline(piece);
  const r = Math.max(...points.map(([x, y]) => Math.hypot(x - piece.x, y - piece.y))) + 26;
  const loop: Point[] = Array.from({ length: 40 }, (_, i) => {
    const a = (i / 40) * Math.PI * 2;
    return [piece.x + r * Math.cos(a), piece.y + r * Math.sin(a)];
  });
  const d = toPath(wobble(loop, 2, 6));
  return `<g class="ring" fill="none" stroke-linejoin="round"><path d="${d}" stroke="#fff" stroke-width="18"/><path d="${d}" stroke="#d6332a" stroke-width="9"/></g>`;
}

let copies = 0;
/** 대작은 가리개와 빗금 틀에 이름을 쓴다. 같은 원본을 여러 번 그려도 숨겨진 쪽의 틀을 쓰지 않게 이름을 나눈다. */
const own = (svg: string) => (svg.includes('epic') ? svg.replace(/epic\d+/g, `$&x${copies++}y`) : svg);
/** 손그림 원본. 내용은 서버가 보내 준 우리 그림이다. */
export const sketchPicture = (svg: string, { label = '', grid = false } = {}) =>
  `<svg class="picture" viewBox="0 0 ${W} ${H}" role="img" aria-label="${label}">${grid ? guides : ''}${own(svg)}</svg>`;

export const picture = (pieces: Piece[], { extra = '', label = '', grid = false } = {}) =>
  `<svg class="picture" viewBox="0 0 ${W} ${H}" role="img" aria-label="${label}">${grid ? guides : ''}${piecesSvg(pieces)}${extra}</svg>`;
