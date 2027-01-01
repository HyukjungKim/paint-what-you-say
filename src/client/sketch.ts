import { ERASER, INK_LIMIT, PENS, WIDTHS, countPoints, type Stroke } from '../shared/ink';
import { H, W } from '../shared/shapes';
import { WIDE } from './desk';
import { icon } from './icons';
import type { Pad, Send } from './pad';
import { drawStroke, paint } from './pens';
import { guides } from './render';
import { lift, scribble } from './sound';

/** 한 메시지에 담는 점의 수 */
const CHUNK = 3_000;
const STEP = 5;

const clamp = (v: number, max: number) => Math.round(Math.max(0, Math.min(max, v)));

/** 펜 3색, 굵기 2종, 지우개, 되돌리기로 그리는 판 */
export class Sketch implements Pad {
  readonly el = document.createElement('div');
  private pen = 0;
  private width = 0;
  private live: { id: number; touch: boolean; stroke: Stroke } | null = null;
  /** 서버와 똑같은 앞쪽 획의 수 */
  private same: number;
  /** 서버에 있는 획의 수 */
  private there: number;
  private points: number;
  private canvas: HTMLCanvasElement;
  private ctx: CanvasRenderingContext2D;

  constructor(private strokes: Stroke[], private onChange: () => void, private onFull: () => void, hint: string) {
    this.strokes = [...strokes];
    this.same = this.there = strokes.length;
    this.points = countPoints(strokes);
    this.el.className = 'editor sketch';
    // 넓은 화면에서는 도화지가 커지므로 더 촘촘하게 그린다.
    const fine = matchMedia(WIDE).matches ? 2 : 1;
    this.el.innerHTML = `
      <div class="board"><div class="paper"><svg viewBox="0 0 ${W} ${H}" aria-hidden="true">${guides}</svg><canvas width="${W * fine}" height="${H * fine}" role="img" aria-label="내 도화지"></canvas><p class="hint" data-hint>${hint}<br />여기에 그려 보세요</p></div></div>
      <div class="pens" role="toolbar" aria-label="그리기 도구">
        ${PENS.map((p, i) => `<button type="button" class="pen" data-pen="${i}" aria-label="${p.name} 펜" style="--c:${p.color}"><i></i></button>`).join('')}
        <button type="button" data-pen="${ERASER}" aria-label="지우개">${icon('eraser')}</button>
        ${WIDTHS.map((w, i) => `<button type="button" class="width" data-width="${i}" aria-label="${w.name}"><i style="height:${i ? 11 : 4}px"></i></button>`).join('')}
        <button type="button" data-undo aria-label="되돌리기">${icon('undo')}</button>
      </div>`;
    this.canvas = this.el.querySelector('canvas')!;
    this.ctx = this.canvas.getContext('2d')!;
    paint(this.canvas, this.strokes);
    this.el.querySelector<HTMLElement>('[data-hint]')!.hidden = !!strokes.length;

    this.canvas.addEventListener('pointerdown', (e) => this.down(e));
    this.canvas.addEventListener('pointermove', (e) => this.move(e));
    for (const type of ['pointerup', 'pointercancel'] as const)
      this.canvas.addEventListener(type, (e) => {
        if (this.live?.id === e.pointerId) this.finish();
      });
    this.el.querySelectorAll<HTMLButtonElement>('[data-pen]').forEach((b) => b.addEventListener('click', () => this.choose({ pen: Number(b.dataset.pen) })));
    this.el.querySelectorAll<HTMLButtonElement>('[data-width]').forEach((b) => b.addEventListener('click', () => this.choose({ width: Number(b.dataset.width) })));
    this.el.querySelector('[data-undo]')!.addEventListener('click', () => this.undo());
    this.choose({});
  }

  get empty(): boolean {
    return !this.strokes.some((s) => s.pen !== ERASER);
  }

  push(round: number, send: Send): boolean {
    while (this.same < this.strokes.length || this.there > this.strokes.length) {
      const strokes: Stroke[] = [];
      let points = 0;
      for (const s of this.strokes.slice(this.same)) {
        points += s.points.length / 2;
        if (strokes.length && points > CHUNK) break;
        strokes.push(s);
      }
      if (!send({ t: 'ink', round, from: this.same, strokes })) return false;
      this.same += strokes.length;
      this.there = this.same;
    }
    return true;
  }

  /** 서버가 가진 그림을 받으면 merge에서 맞춰 본다. */
  resend(): void {}

  /** 서버의 그림과 앞에서부터 비교해, 다른 곳부터 다시 보낸다. 이 화면의 그림이 항상 최신이다. */
  merge(server: Stroke[]): void {
    const different = this.strokes.findIndex((s, i) => server[i]?.id !== s.id);
    this.same = different < 0 ? this.strokes.length : different;
    this.there = server.length;
  }

  settle(): void {
    if (this.live) this.finish();
  }

  private choose({ pen = this.pen, width = this.width }): void {
    [this.pen, this.width] = [pen, width];
    this.el.querySelectorAll<HTMLElement>('[data-pen]').forEach((b) => b.setAttribute('aria-pressed', String(Number(b.dataset.pen) === pen)));
    this.el.querySelectorAll<HTMLElement>('[data-width]').forEach((b) => b.setAttribute('aria-pressed', String(Number(b.dataset.width) === width)));
    this.el.querySelector<HTMLButtonElement>('[data-undo]')!.disabled = !this.strokes.length;
  }

  private spot(e: PointerEvent): [number, number] {
    const box = this.canvas.getBoundingClientRect();
    return [clamp(((e.clientX - box.left) / box.width) * W, W), clamp(((e.clientY - box.top) / box.height) * H, H)];
  }

  private down(e: PointerEvent): void {
    e.preventDefault();
    // 애플펜슬보다 손바닥이 먼저 닿았으면, 손바닥이 그은 것을 지우고 펜으로 그린다.
    if (e.pointerType === 'pen' && this.live?.touch) {
      this.live = null;
      lift();
      paint(this.canvas, this.strokes);
    }
    // 두 번째 손가락이나 손바닥은 무시한다.
    if (this.live || (e.pointerType === 'mouse' && e.button !== 0)) return;
    if (this.strokes.length >= INK_LIMIT.strokes || this.points >= INK_LIMIT.points - 2) return this.onFull();
    this.canvas.setPointerCapture(e.pointerId);
    this.start(e, this.spot(e));
  }

  private start(e: PointerEvent, at: [number, number]): void {
    const stroke = { id: crypto.getRandomValues(new Uint32Array(1))[0], pen: this.pen, width: this.width, points: [...at] };
    this.el.querySelector<HTMLElement>('[data-hint]')!.hidden = true;
    this.live = { id: e.pointerId, touch: e.pointerType === 'touch', stroke };
    this.trace();
  }

  private move(e: PointerEvent): void {
    if (this.live?.id !== e.pointerId) return;
    scribble(Math.hypot(e.movementX, e.movementY), this.live.stroke.pen === ERASER);
    const events = e.getCoalescedEvents?.() ?? [];
    for (const each of events.length ? events : [e]) {
      const { points } = this.live.stroke;
      const [x, y] = this.spot(each);
      if (Math.hypot(x - points[points.length - 2], y - points[points.length - 1]) < STEP) continue;
      if (this.points + points.length / 2 >= INK_LIMIT.points - 1) {
        this.finish();
        return this.onFull();
      }
      points.push(x, y);
      if (points.length / 2 >= INK_LIMIT.perStroke) {
        // 아주 긴 획은 끊어서 이어 그린다.
        this.finish();
        this.start(e, [x, y]);
      }
    }
    this.trace();
  }

  /** 긋고 있는 획을 화면에 보여 준다. */
  private trace(): void {
    const { stroke } = this.live!;
    if (stroke.points.length <= 8) return drawStroke(this.ctx, stroke);
    // 이미 그은 부분은 두고 끝부분만 이어 그린다. 손을 떼면 전체를 매끈하게 다시 그린다.
    drawStroke(this.ctx, { ...stroke, points: stroke.points.slice(-8) });
  }

  private finish(): void {
    lift();
    const { stroke } = this.live!;
    this.live = null;
    this.strokes.push(stroke);
    this.points += stroke.points.length / 2;
    this.changed();
  }

  private undo(): void {
    if (this.live) return;
    const last = this.strokes.pop();
    if (!last) return;
    this.points -= last.points.length / 2;
    this.same = Math.min(this.same, this.strokes.length);
    this.changed();
  }

  private changed(): void {
    paint(this.canvas, this.strokes);
    this.choose({});
    this.onChange();
  }
}
