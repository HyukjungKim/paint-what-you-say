/** 손그림 원본. 브라우저 파일에 들어가지 않도록 서버 쪽 코드에서만 불러온다. */
export interface Sketch {
  title: string;
  /** 그림마다 정해 둔 금지어 3개 */
  forbidden: [string, string, string];
  /** 펜과 선. k 검정, r 빨강, b 파랑이고 대문자는 굵은 펜이다. */
  lines: [pen: 'k' | 'r' | 'b' | 'K' | 'R' | 'B', path: string][];
}

export const o = (x: number, y: number, rx: number, ry = rx) => `M${x - rx} ${y}a${rx} ${ry} 0 1 0 ${rx * 2} 0a${rx} ${ry} 0 1 0 ${-rx * 2} 0`;
export const box = (x: number, y: number, w: number, h: number, r = 14) =>
  `M${x + r} ${y}H${x + w - r}Q${x + w} ${y} ${x + w} ${y + r}V${y + h - r}Q${x + w} ${y + h} ${x + w - r} ${y + h}H${x + r}Q${x} ${y + h} ${x} ${y + h - r}V${y + r}Q${x} ${y} ${x + r} ${y}Z`;
/** 점처럼 찍은 눈 */
export const dot = (x: number, y: number) => o(x, y, 5);
