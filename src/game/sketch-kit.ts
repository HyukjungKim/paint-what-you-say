type Ink = 'k' | 'r' | 'b' | 'K' | 'R' | 'B';
/**
 * k 검정, r 빨강, b 파랑이고 대문자는 굵은 펜이다.
 * +가 붙으면 속이 막힌 물체라서 뒤에 있는 선을 가린다. /가 붙으면 그 안을 빗금으로 칠한다.
 * -는 선 없이 가리기만 한다.
 */
export type Pen = Ink | `${Ink}+` | `${Ink}/` | '-';

/** 손그림 원본. 브라우저 파일에 들어가지 않도록 서버 쪽 코드에서만 불러온다. */
export interface Sketch {
  title: string;
  /** 그림마다 정해 둔 금지어 3개 */
  forbidden: [string, string, string];
  /** 뒤에 있는 것부터 차례로 그린다. */
  lines: [pen: Pen, path: string][];
  /** 선 대신 통째로 만들어 둔 그림 */
  art?: string;
}

export const o = (x: number, y: number, rx: number, ry = rx) => `M${x - rx} ${y}a${rx} ${ry} 0 1 0 ${rx * 2} 0a${rx} ${ry} 0 1 0 ${-rx * 2} 0`;
export const box = (x: number, y: number, w: number, h: number, r = 14) =>
  `M${x + r} ${y}H${x + w - r}Q${x + w} ${y} ${x + w} ${y + r}V${y + h - r}Q${x + w} ${y + h} ${x + w - r} ${y + h}H${x + r}Q${x} ${y + h} ${x} ${y + h - r}V${y + r}Q${x} ${y} ${x + r} ${y}Z`;
/** 점처럼 찍은 눈 */
export const dot = (x: number, y: number) => o(x, y, 5);
export const eyes = (x: number, y: number, gap = 45) => dot(x - gap, y) + dot(x + gap, y);
/** 입꼬리가 올라간 입. h가 음수면 울상이다. */
export const mouth = (x: number, y: number, w = 35, h = 40) => `M${x - w} ${y}Q${x} ${y + h} ${x + w} ${y}`;
export const face = (x: number, y: number, gap = 45) => eyes(x, y, gap) + mouth(x, y + 45);
export const wave = (x: number, y: number, n: number, w = 44, h = 40) => `M${x} ${y}` + `q${w} ${-h} ${w * 2} 0`.repeat(n);
export const spin = (x: number, y: number, r: number, deg: number) => `${Math.round(x + r * Math.cos((deg * Math.PI) / 180))} ${Math.round(y + r * Math.sin((deg * Math.PI) / 180))}`;
export const star = (x: number, y: number, r: number) => 'M' + Array.from({ length: 10 }, (_, i) => spin(x, y, i % 2 ? r * 0.45 : r, i * 36 - 90)).join('L') + 'Z';
export const rays = (x: number, y: number, from: number, to: number, n: number, start = 0, end = 360) =>
  Array.from({ length: n }, (_, i) => start + ((end - start) * i) / (end - start === 360 ? n : n - 1)).map((a) => `M${spin(x, y, from, a)}L${spin(x, y, to, a)}`).join('');
export const heart = (x: number, y: number, s: number) => `M${x} ${y + s}Q${x - s * 1.6} ${y - s * 0.1} ${x - s * 0.8} ${y - s * 0.7}Q${x - s * 0.2} ${y - s} ${x} ${y - s * 0.3}Q${x + s * 0.2} ${y - s} ${x + s * 0.8} ${y - s * 0.7}Q${x + s * 1.6} ${y - s * 0.1} ${x} ${y + s}Z`;
export const drop = (x: number, y: number, s: number) => `M${x} ${y - s}Q${x + s} ${y + s * 0.3} ${x} ${y + s * 0.6}Q${x - s} ${y + s * 0.3} ${x} ${y - s}Z`;
export const cloud = (x: number, y: number, s: number) => `M${x - s} ${y}q${-s * 0.5} ${-s * 0.6} ${s * 0.3} ${-s * 0.6}q${s * 0.2} ${-s * 0.7} ${s * 0.8} ${-s * 0.3}q${s * 0.7} ${-s * 0.2} ${s * 0.6} ${s * 0.4}q${s * 0.5} ${s * 0.1} ${s * 0.2} ${s * 0.5}Z`;
