import { H, W, type Piece } from '../shared/shapes';
import type { Stroke } from '../shared/ink';
import { paint, penDefs } from './pens';
import { inkDefs, piecesSvg } from './render';

export interface Exhibit {
  title: string;
  /** 제목 뒤에 붙는 점수 */
  label: string;
  /** 조각이거나 손그림 원본의 SVG */
  source: Piece[] | string;
  art: Piece[] | Stroke[];
  sketch: boolean;
}

const PAPER = '#fbfcfa';
const INK = '#2c3a47';

function ink(strokes: Stroke[]): HTMLCanvasElement {
  const canvas = Object.assign(document.createElement('canvas'), { width: W, height: H });
  paint(canvas, strokes);
  return canvas;
}

function load(source: Piece[] | string, width: number): Promise<HTMLImageElement> {
  const body = typeof source === 'string' ? `<defs>${penDefs()}</defs>${source}` : inkDefs('g') + piecesSvg(source, 'g');
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${(width * H) / W}" viewBox="0 0 ${W} ${H}">${body}</svg>`;
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = reject;
    img.src = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`;
  });
}

/** 한 줄에 들어가지 않으면 두 줄로 나눈다. */
function lines(ctx: CanvasRenderingContext2D, text: string, width: number): string[] {
  const out = [''];
  for (const word of text.split(' ')) {
    const next = out[out.length - 1] ? `${out[out.length - 1]} ${word}` : word;
    if (ctx.measureText(next).width > width && out[out.length - 1]) out.push(word);
    else out[out.length - 1] = next;
  }
  return out;
}

/** 전시회 벽 한 장을 그린다. */
export async function galleryImage(exhibits: Exhibit[], headline: string, average: number): Promise<Blob> {
  const canvas = document.createElement('canvas');
  const [cw, frame, art] = [1080, 440, 384];
  const rowHeight = 730;
  canvas.width = cw;
  canvas.height = 300 + rowHeight * Math.ceil(exhibits.length / 2) + 40;
  const ctx = canvas.getContext('2d')!;
  const text = ['말로 그리는 그림', headline, `평균 ${average}점`, ...exhibits.map((e) => `${e.title}(${e.label})`)].join('');
  await document.fonts.load('700 40px Gaegu', text);

  ctx.fillStyle = '#cfdcdd';
  ctx.fillRect(0, 0, cw, canvas.height);
  ctx.textAlign = 'center';
  ctx.fillStyle = INK;
  ctx.font = '700 40px Gaegu';
  ctx.fillText('말로 그리는 그림', cw / 2, 82);
  ctx.font = '700 66px Gaegu';
  ctx.fillText(headline, cw / 2, 164, cw - 80);
  ctx.font = '700 44px Gaegu';
  ctx.fillText(`평균 ${average}점`, cw / 2, 230);

  for (const [i, e] of exhibits.entries()) {
    const x = 70 + (i % 2) * 500;
    const y = 290 + Math.floor(i / 2) * rowHeight;
    const artHeight = (art * H) / W;
    const pad = (frame - art) / 2;
    ctx.save();
    ctx.shadowColor = 'rgba(30,50,60,.35)';
    ctx.shadowBlur = 22;
    ctx.shadowOffsetY = 10;
    ctx.fillStyle = '#9a6a48';
    ctx.fillRect(x, y, frame, artHeight + pad * 2);
    ctx.restore();
    ctx.fillStyle = PAPER;
    ctx.fillRect(x + pad, y + pad, art, artHeight);
    ctx.drawImage(e.sketch ? ink(e.art as Stroke[]) : await load(e.art as Piece[], art * 2), x + pad, y + pad, art, artHeight);

    // 원본은 액자 모서리에 작게 붙인다.
    const [mw, mh] = [116, 145];
    ctx.save();
    ctx.translate(x + frame - 40, y + artHeight + pad * 2 - 50);
    ctx.rotate(0.07);
    ctx.shadowColor = 'rgba(30,50,60,.4)';
    ctx.shadowBlur = 12;
    ctx.fillStyle = PAPER;
    ctx.fillRect(-mw / 2, -mh / 2, mw, mh);
    ctx.shadowColor = 'transparent';
    ctx.globalCompositeOperation = 'multiply';
    ctx.drawImage(await load(e.source, mw * 2), -mw / 2, -mh / 2, mw, mh);
    ctx.restore();

    ctx.fillStyle = INK;
    ctx.textAlign = 'left';
    ctx.font = '700 36px Gaegu';
    const caption = lines(ctx, `${e.title} (${e.label})`, frame - 10);
    caption.slice(0, 3).forEach((line, n) => ctx.fillText(line, x + 4, y + artHeight + pad * 2 + 62 + n * 42, frame));
    ctx.textAlign = 'center';
  }
  return new Promise((resolve, reject) => canvas.toBlob((blob) => (blob ? resolve(blob) : reject(new Error('빈 이미지'))), 'image/png'));
}

export async function saveImage(blob: Blob, toast: (text: string) => void): Promise<void> {
  const file = new File([blob], 'paint-what-you-say.png', { type: 'image/png' });
  // 폰에서는 공유 창의 "이미지 저장"이 사진첩에 바로 들어간다.
  if (matchMedia('(pointer: coarse)').matches && navigator.canShare?.({ files: [file] })) {
    try {
      return await navigator.share({ files: [file] });
    } catch (e) {
      if ((e as Error).name === 'AbortError') return;
    }
  }
  const url = URL.createObjectURL(blob);
  const a = Object.assign(document.createElement('a'), { href: url, download: file.name });
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 10_000);
  toast('이미지를 저장했어요');
}
