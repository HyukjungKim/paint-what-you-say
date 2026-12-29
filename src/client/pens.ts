import { ERASER, PENS, WIDTHS, type Stroke } from '../shared/ink';
import { H, W } from '../shared/shapes';

const TILE = 72;
/** 종이 결 때문에 색이 덜 묻은 자리. 원본과 손그림이 같은 무늬를 쓴다. */
const SPECKS = Array.from({ length: 150 }, (_, i) => {
  const r = (n: number) => (((Math.sin(i * n + n) * 43758.5453) % 1) + 1) % 1;
  return { x: r(12.9898) * TILE, y: r(78.233) * TILE, size: 1 + r(39.425) * 2.4, alpha: 0.12 + r(93.989) * 0.34 };
});

export const penDefs = () =>
  PENS.map(
    ({ color }, i) =>
      `<pattern id="pen${i}" width="${TILE}" height="${TILE}" patternUnits="userSpaceOnUse"><rect width="${TILE}" height="${TILE}" fill="${color}"/>` +
      SPECKS.map((s) => `<rect x="${s.x.toFixed(1)}" y="${s.y.toFixed(1)}" width="${s.size.toFixed(1)}" height="${s.size.toFixed(1)}" fill="#fff" fill-opacity="${s.alpha.toFixed(2)}"/>`).join('') +
      `</pattern><pattern id="hatch${i}" width="18" height="18" patternUnits="userSpaceOnUse" patternTransform="rotate(45)"><rect width="5.5" height="18" fill="${color}"/></pattern>`,
  ).join('');

let tiles: HTMLCanvasElement[] | null = null;
function tileOf(pen: number): HTMLCanvasElement {
  tiles ??= PENS.map(({ color }) => {
    const tile = Object.assign(document.createElement('canvas'), { width: TILE, height: TILE });
    const ctx = tile.getContext('2d')!;
    ctx.fillStyle = color;
    ctx.fillRect(0, 0, TILE, TILE);
    for (const s of SPECKS) {
      ctx.fillStyle = `rgba(255,255,255,${s.alpha})`;
      ctx.fillRect(s.x, s.y, s.size, s.size);
    }
    return tile;
  });
  return tiles[pen];
}

/** 한 획을 그린다. 지우개는 종이색을 덧칠하지 않고 실제로 비운다. 그래야 원본과 겹쳐 볼 수 있다. */
export function drawStroke(ctx: CanvasRenderingContext2D, { pen, width, points }: Stroke): void {
  const erase = pen === ERASER;
  ctx.globalCompositeOperation = erase ? 'destination-out' : 'source-over';
  ctx.strokeStyle = erase ? '#000' : ctx.createPattern(tileOf(pen), 'repeat')!;
  ctx.lineWidth = erase ? WIDTHS[width].eraser : WIDTHS[width].pen;
  ctx.lineCap = ctx.lineJoin = 'round';
  ctx.beginPath();
  ctx.moveTo(points[0], points[1]);
  if (points.length === 2) ctx.lineTo(points[0] + 0.1, points[1]);
  // 점 사이를 곡선으로 이어 손으로 그은 선처럼 부드럽게 만든다.
  for (let i = 2; i < points.length - 2; i += 2) ctx.quadraticCurveTo(points[i], points[i + 1], (points[i] + points[i + 2]) / 2, (points[i + 1] + points[i + 3]) / 2);
  if (points.length > 2) ctx.lineTo(points[points.length - 2], points[points.length - 1]);
  ctx.stroke();
  ctx.globalCompositeOperation = 'source-over';
}

export function paint(canvas: HTMLCanvasElement, strokes: Stroke[]): void {
  const ctx = canvas.getContext('2d')!;
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  ctx.clearRect(0, 0, canvas.width, canvas.height);
  ctx.setTransform(canvas.width / W, 0, 0, canvas.height / H, 0, 0);
  for (const stroke of strokes) drawStroke(ctx, stroke);
}
