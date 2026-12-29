import { MAX_PIECES } from '../shared/config';
import { COLORS, H, ROT_STEP, SHAPES, SHAPE_NAMES, SIZES, W, describe, inside, outline, type Piece, type Shape } from '../shared/shapes';
import type { Pad, Send } from './pad';
import { icon } from './icons';
import { guides, pieceSvg } from './render';

const clamp = (v: number, max: number) => Math.max(0, Math.min(max, v));
const snapRot = (r: number) => (((Math.round(r / ROT_STEP) * ROT_STEP) % 360) + 360) % 360;
const nearestSize = (px: number) => SIZES.reduce((best, s, i) => (Math.abs(s - px) < Math.abs(SIZES[best] - px) ? i : best), 0);

/** 손잡이가 잡히는 거리 */
const KNOB = 62;

type Spot = { x: number; y: number };
type Gesture =
  | { kind: 'drag'; dx: number; dy: number; tap: number; start: Spot; moved: boolean }
  | { kind: 'rotate'; from: number; rot: number }
  | { kind: 'resize'; from: number; size: number }
  | { kind: 'pinch'; angle: number; distance: number; mid: Spot; base: Piece };

/** 조각을 놓고, 옮기고, 돌리고, 키우는 판 */
export class Editor implements Pad {
  readonly el = document.createElement('div');
  pieces: Piece[];
  private dirty = false;
  private selected = -1;
  private color = 0;
  private history: Piece[][] = [];
  private before: Piece[] | null = null;
  private pointers = new Map<number, Spot>();
  /** 고른 조각에 붙은 손잡이의 자리 */
  private knobs: ({ kind: 'rotate' | 'resize' } & Spot)[] = [];
  private gesture: Gesture | null = null;
  private svg: SVGSVGElement;
  private layer: SVGGElement;
  private marks: SVGGElement;

  constructor(pieces: Piece[], private onChange: () => void, hint: string) {
    this.pieces = pieces.map((p) => ({ ...p }));
    this.el.className = 'editor';
    const commit = this.onChange;
    this.onChange = () => {
      this.dirty = true;
      commit();
    };
    this.el.innerHTML = `
      <div class="board"><div class="paper"><svg viewBox="0 0 ${W} ${H}" aria-label="내 도화지">${guides}<g data-layer></g><g data-marks></g></svg><p class="hint" data-hint>${hint}<br /><span class="below">아래 </span>조각을 눌러 꺼내세요</p></div></div>
      <div class="tools" role="toolbar" aria-label="고른 조각 다루기">
        ${[
          ['left', '왼쪽으로 돌리기'],
          ['right', '오른쪽으로 돌리기'],
          ['smaller', '작게'],
          ['bigger', '크게'],
          ['back', '뒤로 보내기'],
          ['front', '앞으로 가져오기'],
          ['copy', '하나 더'],
          ['trash', '버리기'],
          ['undo', '되돌리기'],
        ]
          .map(([id, label]) => `<button type="button" data-tool="${id}" aria-label="${label}">${icon(id)}</button>`)
          .join('')}
      </div>
      <div class="colors" role="group" aria-label="색">
        ${COLORS.map((c, i) => `<button type="button" data-color="${i}" aria-label="${c.name}" style="--c:${c.fill};--l:${c.line}"></button>`).join('')}
      </div>
      <div class="tray" role="group" aria-label="조각 상자">
        ${SHAPES.map((s) => `<button type="button" data-shape="${s}" aria-label="${SHAPE_NAMES[s]} 꺼내기"><svg viewBox="-60 -60 120 120" aria-hidden="true"></svg></button>`).join('')}
      </div>`;
    this.svg = this.el.querySelector('.board svg')!;
    this.layer = this.el.querySelector('[data-layer]')!;
    this.marks = this.el.querySelector('[data-marks]')!;

    this.svg.addEventListener('pointerdown', (e) => this.down(e));
    this.svg.addEventListener('pointermove', (e) => this.move(e));
    for (const type of ['pointerup', 'pointercancel'] as const) this.svg.addEventListener(type, (e) => this.up(e));
    this.el.querySelectorAll<HTMLButtonElement>('[data-tool]').forEach((b) => b.addEventListener('click', () => this.tool(b.dataset.tool!)));
    this.el.querySelectorAll<HTMLButtonElement>('[data-color]').forEach((b) => b.addEventListener('click', () => this.paint(Number(b.dataset.color))));
    this.el.querySelectorAll<HTMLButtonElement>('[data-shape]').forEach((b) => this.trayButton(b, b.dataset.shape as Shape));
    this.draw();
  }

  get empty(): boolean {
    return !this.pieces.length;
  }

  push(round: number, send: Send): boolean {
    if (this.dirty && send({ t: 'draw', round, pieces: this.pieces })) this.dirty = false;
    return !this.dirty;
  }

  /** 끊기기 직전에 보낸 것은 사라졌을 수 있으니 한 번 더 보낸다. */
  resend(): void {
    this.dirty = true;
  }

  settle(): void {
    if (this.before) this.onChange();
  }

  /** 상자에서 누르면 가운데에, 끌면 손가락 아래에 조각이 나온다. */
  private trayButton(button: HTMLButtonElement, shape: Shape): void {
    let start: Spot | null = null;
    let made = false;
    button.addEventListener('pointerdown', (e) => {
      start = { x: e.clientX, y: e.clientY };
      made = false;
      button.setPointerCapture(e.pointerId);
    });
    button.addEventListener('pointermove', (e) => {
      if (!start) return;
      if (!made) {
        if (Math.hypot(e.clientX - start.x, e.clientY - start.y) < 8 || this.pieces.length >= MAX_PIECES) return;
        made = true;
        this.begin();
        this.add(shape, this.spot(e));
      }
      const at = this.spot(e);
      const piece = this.pieces[this.selected];
      if (!piece) return;
      piece.x = clamp(at.x, W);
      piece.y = clamp(at.y, H);
      this.draw();
    });
    const finish = (e: PointerEvent) => {
      if (start && made) {
        const at = this.spot(e);
        // 도화지 밖에 놓으면 도로 넣은 것으로 본다.
        if (at.x < -40 || at.x > W + 40 || at.y < -40 || at.y > H + 40) {
          this.pieces.splice(this.selected, 1);
          this.selected = -1;
        }
        this.commit();
      }
      start = null;
    };
    button.addEventListener('pointerup', finish);
    button.addEventListener('pointercancel', finish);
    button.addEventListener('click', () => {
      if (made) return void (made = false);
      if (this.pieces.length >= MAX_PIECES) return;
      this.begin();
      const step = (this.pieces.length % 5) * 24;
      this.add(shape, { x: W / 2 + step - 48, y: H / 2 + step - 48 });
      this.commit();
    });
  }

  private add(shape: Shape, at: Spot): void {
    this.pieces.push({ shape, color: this.color, x: clamp(at.x, W), y: clamp(at.y, H), rot: 0, size: 2 });
    this.selected = this.pieces.length - 1;
  }

  private begin(): void {
    this.before ??= this.pieces.map((p) => ({ ...p }));
  }

  /** 바뀐 것이 있으면 되돌릴 수 있게 남기고 서버에 알린다. */
  private commit(): void {
    const { before } = this;
    this.before = null;
    for (const p of this.pieces) [p.x, p.y] = [Math.round(p.x), Math.round(p.y)];
    if (before && JSON.stringify(before) !== JSON.stringify(this.pieces)) {
      this.history = [...this.history.slice(-59), before];
      this.onChange();
    }
    this.draw();
  }

  private spot(e: { clientX: number; clientY: number }): Spot {
    const m = this.svg.getScreenCTM()!.inverse();
    return { x: m.a * e.clientX + m.c * e.clientY + m.e, y: m.b * e.clientX + m.d * e.clientY + m.f };
  }

  private contains(i: number, at: Spot): boolean {
    return i >= 0 && inside(outline(this.pieces[i]), at.x, at.y);
  }

  private topAt(at: Spot): number {
    for (let i = this.pieces.length - 1; i >= 0; i--) if (this.contains(i, at)) return i;
    // 작은 조각은 조금 빗나가도 잡힌다.
    let best = -1;
    let near = 60;
    this.pieces.forEach((p, i) => {
      const d = Math.hypot(p.x - at.x, p.y - at.y);
      if (d < near) [best, near] = [i, d];
    });
    return best;
  }

  private down(e: PointerEvent): void {
    e.preventDefault();
    const at = this.spot(e);
    this.svg.setPointerCapture(e.pointerId);
    this.pointers.set(e.pointerId, at);
    const handle = this.pointers.size === 1 ? this.knobs.find((k) => Math.hypot(k.x - at.x, k.y - at.y) <= KNOB)?.kind : undefined;
    if (this.pointers.size === 2 && this.selected >= 0) {
      const [a, b] = [...this.pointers.values()];
      this.begin();
      this.gesture = {
        kind: 'pinch',
        angle: Math.atan2(b.y - a.y, b.x - a.x),
        distance: Math.max(40, Math.hypot(b.x - a.x, b.y - a.y)),
        mid: { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 },
        base: { ...this.pieces[this.selected] },
      };
      return;
    }
    if (this.pointers.size > 1) return;
    this.begin();
    if (handle && this.selected >= 0) {
      const p = this.pieces[this.selected];
      this.gesture =
        handle === 'rotate'
          ? { kind: 'rotate', from: Math.atan2(at.y - p.y, at.x - p.x), rot: p.rot }
          : { kind: 'resize', from: Math.max(30, Math.hypot(at.x - p.x, at.y - p.y)), size: SIZES[p.size] };
      return;
    }
    const top = this.topAt(at);
    // 이미 고른 조각은 다른 조각 밑에 있어도 끌 수 있다.
    if (!this.contains(this.selected, at)) this.selected = top;
    if (this.selected >= 0) {
      const p = this.pieces[this.selected];
      this.gesture = { kind: 'drag', dx: p.x - at.x, dy: p.y - at.y, tap: top, start: at, moved: false };
    }
    this.draw();
  }

  private move(e: PointerEvent): void {
    if (!this.pointers.has(e.pointerId)) return;
    const at = this.spot(e);
    this.pointers.set(e.pointerId, at);
    const g = this.gesture;
    const p = this.pieces[this.selected];
    if (!g || !p) return;
    if (g.kind === 'drag') {
      if (!g.moved && Math.hypot(at.x - g.start.x, at.y - g.start.y) < 10) return;
      g.moved = true;
      p.x = clamp(at.x + g.dx, W);
      p.y = clamp(at.y + g.dy, H);
    } else if (g.kind === 'rotate') {
      p.rot = snapRot(g.rot + ((Math.atan2(at.y - p.y, at.x - p.x) - g.from) * 180) / Math.PI);
    } else if (g.kind === 'resize') {
      p.size = nearestSize((g.size * Math.hypot(at.x - p.x, at.y - p.y)) / g.from);
    } else {
      const [a, b] = [...this.pointers.values()];
      if (!b) return;
      p.rot = snapRot(g.base.rot + ((Math.atan2(b.y - a.y, b.x - a.x) - g.angle) * 180) / Math.PI);
      p.size = nearestSize((SIZES[g.base.size] * Math.hypot(b.x - a.x, b.y - a.y)) / g.distance);
      p.x = clamp(g.base.x + (a.x + b.x) / 2 - g.mid.x, W);
      p.y = clamp(g.base.y + (a.y + b.y) / 2 - g.mid.y, H);
    }
    this.draw();
  }

  private up(e: PointerEvent): void {
    if (!this.pointers.delete(e.pointerId)) return;
    const g = this.gesture;
    if (g?.kind === 'drag' && !g.moved) this.selected = g.tap;
    this.gesture = null;
    if (this.pointers.size === 0 || g) this.commit();
  }

  private paint(color: number): void {
    this.color = color;
    const p = this.pieces[this.selected];
    if (p) {
      this.begin();
      p.color = color;
      this.commit();
    }
    this.draw();
  }

  private tool(id: string): void {
    if (id === 'undo') {
      const last = this.history.pop();
      if (!last) return;
      this.pieces = last;
      this.selected = Math.min(this.selected, last.length - 1);
      this.onChange();
      return this.draw();
    }
    const i = this.selected;
    const p = this.pieces[i];
    if (!p) return;
    this.begin();
    if (id === 'left') p.rot = snapRot(p.rot - ROT_STEP);
    if (id === 'right') p.rot = snapRot(p.rot + ROT_STEP);
    if (id === 'smaller') p.size = Math.max(0, p.size - 1);
    if (id === 'bigger') p.size = Math.min(SIZES.length - 1, p.size + 1);
    if (id === 'back' && i > 0) this.swap(i, i - 1);
    if (id === 'front' && i < this.pieces.length - 1) this.swap(i, i + 1);
    if (id === 'copy' && this.pieces.length < MAX_PIECES) {
      this.pieces.push({ ...p, x: clamp(p.x + 50, W), y: clamp(p.y + 50, H) });
      this.selected = this.pieces.length - 1;
    }
    if (id === 'trash') {
      this.pieces.splice(i, 1);
      this.selected = -1;
    }
    this.commit();
  }

  private swap(a: number, b: number): void {
    [this.pieces[a], this.pieces[b]] = [this.pieces[b], this.pieces[a]];
    this.selected = b;
  }

  private draw(): void {
    this.layer.innerHTML = this.pieces.map((p) => pieceSvg(p)).join('');
    // 처음 하는 사람을 위한 안내. 첫 조각을 꺼내면 사라진다.
    this.el.querySelector<HTMLElement>('[data-hint]')!.hidden = !this.empty || !!this.history.length;
    const p = this.pieces[this.selected];
    if (!p) this.knobs = [];
    this.marks.innerHTML = p ? this.handles(p) : '';
    const color = p?.color ?? this.color;
    if (p) this.color = p.color;
    this.el.querySelectorAll<HTMLButtonElement>('[data-color]').forEach((b, i) => b.setAttribute('aria-pressed', String(i === color)));
    this.el.querySelectorAll<HTMLButtonElement>('[data-tool]').forEach((b) => {
      b.disabled = b.dataset.tool === 'undo' ? !this.history.length : !p;
    });
    const full = this.pieces.length >= MAX_PIECES;
    this.el.querySelectorAll<HTMLButtonElement>('[data-shape]').forEach((b) => {
      b.disabled = full;
      if (b.dataset.tint === String(color)) return;
      b.dataset.tint = String(color);
      b.querySelector('svg')!.innerHTML = pieceSvg({ shape: b.dataset.shape as Shape, color, x: 0, y: 0, rot: 0, size: 0 });
    });
  }

  private handles(p: Piece): string {
    const points = outline(p);
    const reach = Math.max(...points.map(([x, y]) => Math.hypot(x - p.x, y - p.y)));
    const d = `M${points.map(([x, y]) => `${x} ${y}`).join('L')}Z`;
    // 손잡이가 도화지 밖으로 나가면 반대쪽에 붙인다.
    const up = p.y - reach - 70 > 40 ? -1 : 1;
    const side = p.x + reach + 60 < W - 30 ? 1 : -1;
    const [rx, ry] = [clamp(p.x, W), clamp(p.y + up * (reach + 64), H)];
    const [sx, sy] = [clamp(p.x + side * (reach + 54), W), p.y];
    // 크기 손잡이가 나중에 그려져 위에 있으니 먼저 찾는다.
    this.knobs = [
      { kind: 'resize', x: sx, y: sy },
      { kind: 'rotate', x: rx, y: ry },
    ];
    const knob = (kind: string, x: number, y: number, mark: string) =>
      `<g data-handle="${kind}" transform="translate(${x} ${y})"><circle r="${KNOB}" fill="transparent"/><circle r="36" fill="#fff" stroke="#2c3a47" stroke-width="5"/>${mark}</g>`;
    return (
      `<g class="selection" fill="none" stroke="#2c3a47" stroke-width="4" aria-label="고른 조각 ${describe(p)}"><path d="${d}" stroke="#fff" stroke-width="9"/><path d="${d}" stroke-dasharray="14 10"/></g>` +
      knob('rotate', rx, ry, '<path d="M-13-9A16 16 0 1 1-15 8M-15-20V-7H-2" fill="none" stroke="#2c3a47" stroke-width="5" stroke-linecap="round" stroke-linejoin="round"/>') +
      knob('resize', sx, sy, '<path d="M-17 0H17M-9-9L-18 0L-9 9M9-9L18 0L9 9" fill="none" stroke="#2c3a47" stroke-width="5" stroke-linecap="round" stroke-linejoin="round"/>')
    );
  }
}
