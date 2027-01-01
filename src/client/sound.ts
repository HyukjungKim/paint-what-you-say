import { ALL, type Name } from './sounds';

/** 소리. 녹음은 모두 위키미디어 공용의 것이고, 출처는 README에 적어 둔다. */

interface Choice {
  effects: boolean;
  /** 정하지 않았으면 방장 폰에서만 노래가 나온다. 한자리에서 여러 대가 함께 울리면 시끄럽기 때문이다. */
  music: boolean | null;
}
const STORE = 'paint-sound';
const choice: Choice = { effects: true, music: null };
try {
  Object.assign(choice, JSON.parse(localStorage.getItem(STORE) ?? '{}'));
} catch {
  // 저장된 것이 없거나 읽을 수 없으면 처음 값을 쓴다.
}

/** 소리마다 다른 크기. 말소리를 가리지 않게 전체를 작게 둔다. */
const LOUD: Partial<Record<Name, number>> = { tap: 0.35, tick: 0.3, pop: 0.4, turn: 0.55, tear: 0.5, clock: 0.35, bell: 0.45, clap: 0.5, polka: 0.22 };
const MUSIC_FADE = 0.6;

let ctx: AudioContext | null = null;
const buffers = new Map<Name, Promise<AudioBuffer | null>>();

function load(name: Name): Promise<AudioBuffer | null> {
  let ready = buffers.get(name);
  if (!ready) {
    ready = fetch(ALL[name])
      .then((r) => r.arrayBuffer())
      .then((data) => ctx!.decodeAudioData(data))
      .catch(() => {
        // 다음에 다시 받아 본다. 소리가 없어도 게임은 그대로 된다.
        buffers.delete(name);
        return null;
      });
    buffers.set(name, ready);
  }
  return ready;
}

/** 브라우저는 처음 누른 뒤에야 소리를 허락한다. */
function wake(): void {
  if (document.hidden) return;
  if (!ctx) {
    if (!('AudioContext' in window)) return;
    // 아이폰에서 무음 스위치를 지키고, 듣던 음악을 끊지 않는다.
    const session = (navigator as { audioSession?: { type: string } }).audioSession;
    if (session) session.type = 'ambient';
    ctx = new AudioContext();
    for (const name of Object.keys(ALL) as Name[]) if (name !== 'polka') void load(name);
  }
  if (ctx.state !== 'running') void ctx.resume().catch(() => undefined);
  tune();
}
for (const type of ['pointerup', 'click', 'keydown']) document.addEventListener(type, wake, { capture: true });
document.addEventListener('visibilitychange', () => {
  if (document.hidden) void ctx?.suspend().catch(() => undefined);
  else if (ctx) void ctx.resume().catch(() => undefined);
});

function start(buffer: AudioBuffer, volume: number, { rate = 1, loop = false, from = 0 } = {}): { source: AudioBufferSourceNode; gain: GainNode } {
  const source = ctx!.createBufferSource();
  const gain = ctx!.createGain();
  source.buffer = buffer;
  source.playbackRate.value = rate;
  source.loop = loop;
  gain.gain.value = volume;
  source.connect(gain).connect(ctx!.destination);
  source.start(0, from);
  return { source, gain };
}

/** 늦게 받은 소리는 때가 지났으니 내지 않는다. */
export function play(name: Name, { rate = 1, volume = 1, late = 0 } = {}): void {
  if (!choice.effects || !ctx || document.hidden) return;
  const asked = Date.now();
  void load(name).then((buffer) => {
    if (!buffer || Date.now() - asked > 600) return;
    const go = () => choice.effects && ctx && start(buffer, (LOUD[name] ?? 0.5) * volume, { rate });
    if (late) window.setTimeout(go, late);
    else go();
  });
}

/** 장난감 피아노의 도를 기준으로 n반음 높은 음 */
export const note = (semitones: number, late = 0, volume = 1): void => play('piano', { rate: 2 ** (semitones / 12), late, volume });
export const tune3 = (steps: number[], gap = 110): void => steps.forEach((s, i) => note(s, i * gap));

/* ---------- 연필 ---------- */

let rubbing: { source: AudioBufferSourceNode; gain: GainNode; rubber: boolean } | null = null;
let rest = 0;

/** 긋는 빠르기에 맞춰 연필이나 지우개 소리를 낸다. 멈추면 잦아든다. */
export function scribble(speed: number, rubber: boolean): void {
  if (!choice.effects || !ctx || ctx.state !== 'running') return;
  if (rubbing && rubbing.rubber !== rubber) lift();
  if (!rubbing) {
    void load('pencil').then((buffer) => {
      if (!buffer || rubbing || !rest) return;
      rubbing = { ...start(buffer, 0, { loop: true, rate: rubber ? 0.55 : 1, from: Math.random() * buffer.duration * 0.8 }), rubber };
    });
  }
  const { currentTime } = ctx;
  rubbing?.gain.gain.setTargetAtTime(Math.min(0.5, 0.1 + speed * 0.012), currentTime, 0.02);
  clearTimeout(rest);
  rest = window.setTimeout(() => rubbing?.gain.gain.setTargetAtTime(0, ctx!.currentTime, 0.03), 70);
}
export function lift(): void {
  clearTimeout(rest);
  rest = 0;
  if (!rubbing) return;
  rubbing.gain.gain.setTargetAtTime(0, ctx!.currentTime, 0.025);
  rubbing.source.stop(ctx!.currentTime + 0.15);
  rubbing = null;
}

/* ---------- 노래와 시계 ---------- */

interface Loop {
  name: Name;
  wanted: boolean;
  on: { source: AudioBufferSourceNode; gain: GainNode } | null;
}
const polka: Loop = { name: 'polka', wanted: false, on: null };
const clock: Loop = { name: 'clock', wanted: false, on: null };
let host = false;

const allowed = (loop: Loop) => loop.wanted && (loop === polka ? (choice.music ?? host) : choice.effects);

function tune(): void {
  if (!ctx) return;
  for (const loop of [polka, clock]) {
    if (!allowed(loop)) {
      if (!loop.on) continue;
      const fade = loop === polka ? MUSIC_FADE : 0.05;
      loop.on.gain.gain.setTargetAtTime(0, ctx.currentTime, fade / 3);
      loop.on.source.stop(ctx.currentTime + fade * 1.5);
      loop.on = null;
    } else if (!loop.on) {
      void load(loop.name).then((buffer) => {
        if (buffer && !loop.on && allowed(loop)) loop.on = start(buffer, LOUD[loop.name]!, { loop: true });
      });
    }
  }
}
/** 노래는 말할 일이 없는 대기실과 전시회에서만 튼다. */
export function music(wanted: boolean, isHost: boolean): void {
  if (polka.wanted === wanted && host === isHost) return;
  polka.wanted = wanted;
  host = isHost;
  tune();
}
export function ticking(wanted: boolean): void {
  if (clock.wanted === wanted) return;
  clock.wanted = wanted;
  tune();
}

/* ---------- 켜고 끄기 ---------- */

export const sounding = () => ({ effects: choice.effects, music: choice.music ?? host });
export function choose(next: Partial<Choice>): void {
  Object.assign(choice, next);
  try {
    localStorage.setItem(STORE, JSON.stringify(choice));
  } catch {
    // 저장하지 못해도 이번에는 그대로 쓴다.
  }
  if (!choice.effects) lift();
  tune();
}

/* ---------- 버튼 ---------- */

/** 버튼마다 나는 소리. 먼저 맞는 것을 쓰고, 여기 없으면 딸깍 소리가 난다. 빈 값은 다른 곳에서 낸다. */
const BUTTONS: [selector: string, run: (() => void) | null][] = [
  ['[data-star], [data-word], [data-start], [data-open], [data-reveal], [data-cover]', null],
  ['[data-shape], [data-tool=copy]', () => play('pop')],
  ['[data-tool=trash]', () => play('tear')],
  ['[data-tool=bigger]', () => play('pop', { rate: 1.35, volume: 0.7 })],
  ['[data-tool=smaller]', () => play('pop', { rate: 0.75, volume: 0.7 })],
  ['[data-tool=undo], [data-undo]', () => play('turn', { rate: 1.7, volume: 0.6 })],
  ['[data-color]', () => play('tick', { rate: 1.3 })],
  ['[data-tool], [data-pen], [data-width], [data-mode], [data-entry]', () => play('tick')],
  ['[data-round], [data-peek]', () => play('turn')],
];
document.addEventListener('click', (e) => {
  const button = (e.target as Element).closest?.<HTMLElement>('button, .switch, label:has(input[type=radio])');
  // 이름표를 누르면 안의 입력 칸이 한 번 더 눌린다.
  if (!button || (e.target as Element).matches('input')) return;
  const found = BUTTONS.find(([selector]) => button.matches(selector));
  if (found) found[1]?.();
  else play('tap');
});
