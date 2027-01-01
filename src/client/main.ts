import '@fontsource/gaegu/korean-700.css';
import '@fontsource/gaegu/latin-700.css';
import '@fontsource/gowun-dodum/korean-400.css';
import '@fontsource/gowun-dodum/latin-400.css';
import './style.css';
import './wide.css';
import { CHARACTERS } from '../shared/characters';
import { FORBIDDEN, LEVELS, MAX_PLAYERS, MIN_PLAYERS, MODES, ROUNDS, STARS, type Level, type Mode } from '../shared/config';
import type { Stroke } from '../shared/ink';
import type { ClientMessage, EntryView, GameView, RefuseReason, ResultView, ServerMessage } from '../shared/protocol';
import { describe, type Piece } from '../shared/shapes';
import { Editor } from './editor';
import { galleryImage, saveImage } from './gallery';
import { icon } from './icons';
import { connect, currentRoom, forgetCurrent, forgetLast, lastRoom, remember, rememberPicture, type Link } from './net';
import type { Pad } from './pad';
import { WIDE, desk } from './desk';
import { paint, penDefs } from './pens';
import { CREDIT } from './sounds';
import { choose, lift, music, note, play, sounding, ticking, tune3 } from './sound';
import { inkDefs, picture, ring, sketchPicture } from './render';
import { Sketch } from './sketch';

const $ = <T extends HTMLElement = HTMLElement>(selector: string, root: Pick<ParentNode, 'querySelector'> = document) => root.querySelector<T>(selector);
const app = $('#app')!;
const notice = $('#notice')!;
const sheet = $('#sheet')!;
const toastBox = $('#toast')!;
$('#ink')!.innerHTML = `${inkDefs()}<defs>${penDefs()}</defs>`;
desk();

let link: Link | null = null;
let view: GameView | null = null;
let viewAt = 0;
let connected = false;
let screen = '';
let pad: Pad | null = null;
/** 서버에서 받은 손그림. '라운드:자리'로 찾는다. */
const inks = new Map<string, Stroke[]>();
/** 라운드별 손그림 원본. 서버는 장면마다 한 번만 보낸다. */
const arts = new Map<number, string>();
let sendTimer = 0;
/** 공개하기를 눌렀지만 끊겨서 아직 전하지 못한 라운드 */
let revealing = -1;
/** 결과 화면에서 자세히 보고 있는 사람 */
let chosen = -1;
let closing = 0;

const nameOf = (v: GameView, seat: number) => CHARACTERS[v.players[seat].character].name;
const others = (v: GameView) => v.players.map((p, seat) => ({ ...p, seat })).filter((p) => p.seat !== v.seat);
const send = (message: ClientMessage) => link?.send(message) ?? false;

/* ---------- 알림과 아래 창 ---------- */

let toastTimer = 0;
function toast(text: string, action?: { label: string; run: () => void }): void {
  clearTimeout(toastTimer);
  toastBox.innerHTML = `<span>${text}</span>${action ? `<button type="button">${action.label}</button>` : ''}`;
  toastBox.classList.add('on');
  $('button', toastBox)?.addEventListener('click', () => {
    toastBox.classList.remove('on');
    action!.run();
  });
  toastTimer = window.setTimeout(() => toastBox.classList.remove('on'), action ? 5000 : 2800);
}

function closeSheet(): void {
  sheet.hidden = true;
  sheet.innerHTML = '';
}
function openSheet(html: string): HTMLElement {
  sheet.innerHTML = `<div class="card" role="dialog" aria-modal="true">${html}</div>`;
  sheet.hidden = false;
  $('button', sheet)?.focus({ preventScroll: true });
  return sheet;
}
sheet.addEventListener('click', (e) => {
  if (e.target === sheet || (e.target as Element).closest('[data-close]')) closeSheet();
});
document.addEventListener('keydown', (e) => {
  if (e.key === 'Escape') closeSheet();
  if (!sheet.hidden || !pad) return;
  // 컴퓨터에서는 자판으로도 되돌리고 버린다.
  const undo = (e.ctrlKey || e.metaKey) && !e.shiftKey && e.code === 'KeyZ';
  const trash = e.key === 'Delete' || e.key === 'Backspace';
  if (!undo && !trash) return;
  e.preventDefault();
  $<HTMLButtonElement>(undo ? '[data-tool=undo], [data-undo]' : '[data-tool=trash]')?.click();
});

/* ---------- 소리 ---------- */

const soundButton = () => {
  const { effects, music: song } = sounding();
  return `<button type="button" class="quiet sound" data-sound aria-label="소리 설정">${icon(effects || song ? 'sound' : 'silent')}</button>`;
};
/** 나가기와 소리 설정. 화면마다 왼쪽 위에 둔다. */
const exits = () => `<nav><button type="button" class="quiet" data-exit>나가기</button>${soundButton()}</nav>`;

document.addEventListener('click', (e) => {
  if (!(e.target as Element).closest?.('[data-sound]')) return;
  const now = sounding();
  const row = (key: string, on: boolean, name: string, note: string) =>
    `<label class="switch"><input type="checkbox" data-hear="${key}" ${on ? 'checked' : ''} /><span><b>${name}</b><small>${note}</small></span></label>`;
  openSheet(`<h2>소리</h2>${row('effects', now.effects, '효과음', '연필, 종이, 버튼, 시계 소리')}${row('music', now.music, '노래', '대기실과 전시회에서만 나와요. 한자리에서 할 때는 한 대만 켜는 게 좋아요')}<p class="credit">${CREDIT}</p><button type="button" data-close>닫기</button>`);
  sheet.querySelectorAll<HTMLInputElement>('[data-hear]').forEach((input) =>
    input.addEventListener('change', () => {
      choose({ [input.dataset.hear!]: input.checked });
      document.querySelectorAll('[data-sound]').forEach((b) => (b.outerHTML = soundButton()));
    }),
  );
});

/** 화면이 바뀔 때 나는 소리 */
function soundScene(v: GameView, before: GameView | null): void {
  // 다시 들어왔을 때는 지나간 소리를 내지 않는다.
  if (!before || before.code !== v.code) return;
  if (v.phase === 'draw') {
    if (before.phase !== 'draw' || before.round !== v.round) {
      play(v.round ? 'turn' : 'bell');
      if (v.epic) play('magic', { late: 350 });
    } else if (v.opened && !before.opened && v.describing) play('turn');
    else if (v.drawing && !before.drawing) play('turn', { rate: 0.85 });
  } else if (v.phase === 'result') {
    play('tear');
    const { entries } = v.result!;
    // 자동으로 채점한 점수만 바로 안다. 손그림은 별점을 고를 때 소리가 난다.
    if (entries.some((e) => e.scored)) cheer(finalOf(best(v.result!)), 450);
  } else if (v.phase === 'gallery') play('clap', { late: 250 });
}

/** 점수에 어울리는 소리 */
function cheer(score: number, late: number): void {
  window.setTimeout(() => {
    if (score >= 80) play('clap');
    tune3(score >= 80 ? [0, 4, 7, 12] : score >= 50 ? [0, 4, 7] : [7, 3, 0], score >= 50 ? 110 : 220);
  }, late);
}

/* ---------- 화면 고정 ---------- */

// 아이폰은 user-scalable=no를 무시하므로 확대 동작을 직접 막는다.
for (const type of ['gesturestart', 'gesturechange', 'dblclick']) document.addEventListener(type, (e) => e.preventDefault(), { passive: false });
document.addEventListener(
  'touchmove',
  (e) => {
    if (e.touches.length > 1 || (e.target as Element).closest?.('.editor')) e.preventDefault();
  },
  { passive: false },
);

let lock: WakeLockSentinel | null = null;
/** 말로 설명하는 동안 화면이 꺼지지 않게 한다. */
async function keepAwake(): Promise<void> {
  const wanted = !!view && view.phase === 'draw' && !document.hidden;
  if (wanted && !lock && 'wakeLock' in navigator) {
    lock = await navigator.wakeLock.request('screen').catch(() => null);
    lock?.addEventListener('release', () => (lock = null));
  } else if (!wanted && lock) await lock.release().catch(() => undefined);
}
document.addEventListener('visibilitychange', () => void keepAwake());

/* ---------- 첫 화면 ---------- */

const HERO: Piece[] = [
  { shape: 'drop', color: 3, x: 640, y: 350, rot: 60, size: 2 },
  { shape: 'circle', color: 4, x: 390, y: 560, rot: 0, size: 5 },
  { shape: 'half', color: 0, x: 390, y: 330, rot: 0, size: 3 },
  { shape: 'star', color: 2, x: 470, y: 530, rot: 0, size: 1 },
  { shape: 'triangle', color: 1, x: 170, y: 620, rot: 270, size: 2 },
  { shape: 'bar', color: 5, x: 390, y: 800, rot: 0, size: 4 },
];
const HERO_COPY: Piece[] = [
  { shape: 'drop', color: 3, x: 560, y: 240, rot: 300, size: 3 },
  { shape: 'circle', color: 4, x: 430, y: 600, rot: 0, size: 4 },
  { shape: 'half', color: 0, x: 340, y: 390, rot: 345, size: 4 },
  { shape: 'star', color: 2, x: 540, y: 620, rot: 15, size: 0 },
  { shape: 'triangle', color: 6, x: 200, y: 700, rot: 180, size: 2 },
  { shape: 'bar', color: 5, x: 440, y: 830, rot: 15, size: 4 },
];

function home(message = ''): void {
  link?.close();
  link = null;
  view = null;
  pad = null;
  lift();
  music(false, false);
  ticking(false);
  inks.clear();
  screen = 'home';
  notice.hidden = true;
  closeSheet();
  const last = lastRoom();
  app.className = 'home';
  app.innerHTML = `
    <main>
      ${soundButton()}
      <div class="hero" aria-hidden="true">
        <figure class="paper">${picture(HERO)}</figure>
        <figure class="paper">${picture(HERO_COPY)}</figure>
      </div>
      <h1>말로 그리는<br />그림</h1>
      <p class="lead">한 사람은 그림을 보고 말로 설명해요.<br />다른 사람은 듣기만 하고 똑같이 만들어요.</p>
      ${message ? `<p class="message" role="alert">${message}</p>` : ''}
      ${last ? `<button type="button" class="primary" data-last>${last}번 방 이어하기</button>` : ''}
      <button type="button" class="${last ? '' : 'primary'}" data-create>방 만들기</button>
      <button type="button" data-solo>혼자 해 보기</button>
      <form>
        <label for="code">방 번호를 받았다면</label>
        <div><input id="code" inputmode="numeric" autocomplete="off" maxlength="4" pattern="[1-9][0-9]{3}" placeholder="0000" required /><button type="submit">들어가기</button></div>
      </form>
    </main>`;
  $('[data-last]')?.addEventListener('click', () => enter(last!));
  const create = async (e: Event, solo: boolean) => {
    const button = e.currentTarget as HTMLButtonElement;
    button.disabled = true;
    try {
      const response = await fetch(`/api/rooms${solo ? '?solo' : ''}`, { method: 'POST' });
      if (!response.ok) throw new Error();
      const { code, token } = (await response.json()) as { code: string; token: string };
      remember(code, token);
      enter(code);
    } catch {
      home('방을 만들지 못했어요. 인터넷 연결을 확인하고 다시 눌러 주세요.');
    }
  };
  $('[data-create]')!.addEventListener('click', (e) => void create(e, false));
  $('[data-solo]')!.addEventListener('click', (e) => void create(e, true));
  $('form')!.addEventListener('submit', (e) => {
    e.preventDefault();
    enter($<HTMLInputElement>('#code')!.value);
  });
}

const REFUSED: Record<RefuseReason, string> = {
  missing: '없는 방이에요. 번호를 다시 확인해 주세요.',
  full: '이미 사람이 다 찬 방이에요.',
  started: '이미 시작한 방이에요. 이번 판이 끝나면 들어올 수 있어요.',
  denied: '방에 있는 사람이 들어오기를 거절했어요.',
};

function enter(code: string): void {
  link?.close();
  view = null;
  connected = false;
  screen = 'enter';
  app.className = 'wait';
  app.innerHTML = `<main><h1>${code}번 방</h1><p>들어가는 중이에요</p><button type="button" data-home>처음으로</button></main>`;
  $('[data-home]')!.addEventListener('click', goHome);
  link = connect(
    code,
    onMessage,
    (state) => {
      connected = state === 'open';
      if (state === 'replaced') {
        forgetCurrent();
        return home('다른 창에서 같은 자리로 들어가서 이 창은 멈췄어요.');
      }
      showNotice();
    },
    flush,
  );
}

function goHome(): void {
  forgetCurrent();
  home();
}

function fillArts(v: GameView): void {
  const fill = (round: number, part?: { svg?: string }) => {
    if (part?.svg) arts.set(round, part.svg);
    else if (part?.svg === '') part.svg = arts.get(round) ?? '';
  };
  fill(v.round, v.describing);
  fill(v.round, v.result);
  v.gallery?.forEach((r, i) => fill(i, r));
}

/** 서버에서 온 변화를 소리로 알린다. */
function heard(v: GameView, before: GameView | null): void {
  music(v.phase === 'lobby' || v.phase === 'gallery', v.seat === v.host);
  soundScene(v, before);
  if (!before || before.phase !== v.phase || before.round !== v.round) return;
  if (v.phase === 'lobby' && v.players.length > before.players.length) play('knock');
  if (v.phase === 'draw' && v.players.some((p, i) => p.done && !before.players[i]?.done)) note(7);
  if (v.phase === 'result') {
    // 누가 눌렀든 별이 차오르는 만큼 음이 올라간다.
    const rated = v.result!.entries.find((e) => e.stars && e.stars !== before.result?.entries.find((b) => b.seat === e.seat)?.stars);
    if (rated) {
      tune3([0, 2, 4, 7, 12].slice(0, rated.stars!), 90);
      if (rated.stars === STARS.max) play('clap', { late: 480 });
    }
  }
}

function onMessage(message: ServerMessage): void {
  if (message.t === 'refused') {
    forgetCurrent();
    if (message.reason === 'missing') forgetLast();
    return home(REFUSED[message.reason]);
  }
  if (message.t === 'waiting') {
    $('.wait p')!.textContent = '끊긴 사람 자리로 들어가려고 해요. 방에 있는 사람이 허락하면 들어가요.';
    return;
  }
  if (message.t === 'joined') {
    pad?.resend();
    return;
  }
  if (message.t === 'ink') {
    inks.set(`${message.round}:${message.seat}`, message.strokes);
    if (pad instanceof Sketch && view?.phase === 'draw' && view.round === message.round) pad.merge(message.strokes);
    return;
  }
  const before = view;
  view = message.view;
  fillArts(view);
  heard(view, before);
  viewAt = Date.now();
  render(view);
}

/* ---------- 그림 보내기 ---------- */

/** 아직 보내지 못한 그림을 보낸다. 끊겨 있으면 다시 이어졌을 때 보낸다. */
function flush(): boolean {
  clearTimeout(sendTimer);
  return !pad || view?.phase !== 'draw' || pad.push(view.round, send);
}
function reveal(): void {
  const sent = flush();
  if (!view || revealing !== view.round) return;
  if (sent && send({ t: 'done', round: view.round, done: true })) revealing = -1;
  else toast('다시 이어지면 바로 공개할게요');
}
function changed(): void {
  clearTimeout(sendTimer);
  sendTimer = window.setTimeout(flush, 150);
}

/* ---------- 게임 화면 ---------- */

function showNotice(): void {
  if (!view) return void (notice.hidden = true);
  const gone = others(view).filter((p) => !p.online);
  let html = '';
  if (!connected) html = '<span>연결이 끊겼어요. 다시 잇는 중이에요.</span>';
  else if (view.rejoinRequest)
    html = '<span>다른 기기가 끊긴 자리로 들어오려고 해요.</span><button type="button" data-no>거절</button><button type="button" class="primary" data-yes>허락</button>';
  else if (gone.length) html = `<span>${gone.map((p) => nameOf(view!, p.seat)).join(', ')} 연결이 끊겼어요. 돌아오면 이어서 할 수 있어요.</span>${view.canSkip ? '<button type="button" data-skip>빼고 공개하기</button>' : ''}`;
  notice.hidden = !html;
  document.body.classList.toggle('noticed', !!html);
  if (notice.dataset.html === html) return;
  notice.dataset.html = html;
  notice.innerHTML = html;
  $('[data-yes]', notice)?.addEventListener('click', () => send({ t: 'admit', ok: true }));
  $('[data-skip]', notice)?.addEventListener('click', () => {
    openSheet('<h2>끊긴 사람을 빼고 공개할까요?</h2><p>모두의 그림이 지금 모습 그대로 공개돼요. 끊긴 사람은 돌아와서 다시 낄 수 있어요.</p><div class="row"><button type="button" data-close>기다리기</button><button type="button" class="primary" data-skip-yes>공개하기</button></div>');
    $('[data-skip-yes]', sheet)!.addEventListener('click', () => {
      closeSheet();
      send({ t: 'skip', round: view!.round });
    });
  });
  $('[data-no]', notice)?.addEventListener('click', () => send({ t: 'admit', ok: false }));
}

function render(v: GameView): void {
  const drawing = v.phase === 'draw' && !!v.drawing;
  const key = `${v.code}:${v.phase}:${v.phase === 'draw' || v.phase === 'result' ? v.round : ''}:${drawing}:${v.phase === 'draw' && !drawing && v.opened}`;
  if (key !== screen) {
    screen = key;
    closeSheet();
    toastBox.classList.remove('on');
    if (!drawing) {
      pad = null;
      lift();
    }
    window.scrollTo(0, 0);
    if (v.phase === 'lobby') mountLobby(v);
    else if (v.phase === 'result') mountResult(v, v.result!);
    else if (v.phase === 'gallery') mountGallery(v, v.gallery!);
    else if (drawing) mountDrawer(v);
    else mountDescriber(v);
  } else if (drawing) reveal();
  if (v.phase === 'lobby') patchLobby(v);
  if (v.phase === 'draw') patchStatus(v);
  if (v.phase === 'result') patchResult(v, v.result!);
  showNotice();
  tickClock();
  void keepAwake();
}

function leave(): void {
  const lobby = view?.phase === 'lobby';
  const over = lobby || !!view?.solo;
  openSheet(`<h2>${view?.solo ? '혼자 해 보기를 끝낼까요?' : '방에서 나갈까요?'}</h2><p>${view?.solo ? '지금까지 한 그림은 남지 않아요.' : lobby ? '방 번호로 다시 들어올 수 있어요.' : '첫 화면의 이어하기로 같은 자리에 돌아올 수 있어요.'}</p><div class="row"><button type="button" data-close>계속하기</button><button type="button" class="primary" data-leave>나가기</button></div>`);
  $('[data-leave]', sheet)!.addEventListener('click', () => {
    flush();
    send({ t: 'leave' });
    if (over) forgetLast();
    goHome();
  });
}

const badge = (character: number, note = '') =>
  `<span class="who" style="--c:${CHARACTERS[character].color}"><i aria-hidden="true"></i><b>${CHARACTERS[character].name}</b>${note ? `<small>${note}</small>` : ''}</span>`;

function mountLobby(v: GameView): void {
  app.className = 'lobby';
  app.innerHTML = `
    <main>
      <header>${exits()}</header>
      <div class="column">${
        v.solo
          ? '<section class="solo"><h1>혼자 해 보기</h1><p>원본을 잘 본 다음, 덮고 기억해서 똑같이 만들어요. 여기서 본 그림은 다음에 만드는 방에서 되도록 빼 드려요.</p></section>'
          : `<section class="ticket paper"><p>방 번호</p><strong data-code></strong><button type="button" data-invite>초대 링크 보내기</button></section>
      <ul class="people" data-people></ul>`
      }</div>
      <div class="column"><fieldset class="modes"><legend>놀이 방법</legend>
        ${(Object.keys(MODES) as Mode[]).map((m) => `<label><input type="radio" name="mode" value="${m}" /><span><b>${MODES[m].label}</b><small>${MODES[m].hint}</small></span></label>`).join('')}
      </fieldset>
      <fieldset data-level><legend>난이도</legend>
        ${(Object.keys(LEVELS) as Level[]).map((l) => `<label><input type="radio" name="level" value="${l}" /><span><b>${LEVELS[l].label}</b><small>${LEVELS[l].hint}</small></span></label>`).join('')}
      </fieldset>
      <label class="switch"><input type="checkbox" data-timed /><span><b>3분 모드</b><small>시간이 다 되면 마무리 20초를 더 줘요</small></span></label>
      ${v.solo ? '' : `<ol class="rules">
        <li>설명하는 사람만 원본을 봐요. 손짓하거나 화면을 보여주면 안 돼요.</li>
        <li>금지어를 말하면 한 번에 5점이 깎여요. 듣는 사람이 눌러서 기록해요.</li>
        <li>질문은 마음껏 해도 돼요. ${ROUNDS}라운드 동안 번갈아 설명해요.</li>
      </ol>`}
      <footer><button type="button" class="primary" data-start></button></footer></div>
    </main>`;
  $('[data-exit]')!.addEventListener('click', leave);
  $('[data-invite]')?.addEventListener('click', invite);
  $('[data-start]')!.addEventListener('click', () => send({ t: 'start' }));
  app.querySelectorAll<HTMLInputElement>('fieldset input, .switch input').forEach((input) =>
    input.addEventListener('change', () =>
      send({
        t: 'settings',
        settings: { mode: $<HTMLInputElement>('[name=mode]:checked')!.value as Mode, level: $<HTMLInputElement>('[name=level]:checked')!.value as Level, timed: $<HTMLInputElement>('[data-timed]')!.checked },
      }),
    ),
  );
}

async function invite(): Promise<void> {
  const url = `${location.origin}/?room=${view!.code}`;
  try {
    if (navigator.share) return await navigator.share({ title: '말로 그리는 그림', text: `방 번호 ${view!.code}`, url });
    await navigator.clipboard.writeText(url);
    toast('초대 링크를 복사했어요');
  } catch (e) {
    if ((e as Error).name !== 'AbortError') toast(`방 번호를 알려 주세요: ${view!.code}`);
  }
}

function patchLobby(v: GameView): void {
  const host = v.seat === v.host;
  if (!v.solo) $('[data-code]')!.textContent = v.code;
  if (!v.solo) $('[data-people]')!.innerHTML =
    v.players.map((p, i) => `<li class="${p.online ? '' : 'off'}">${badge(p.character, [i === v.seat ? '나' : '', i === v.host ? '방장' : '', p.online ? '' : '연결 끊김'].filter(Boolean).join(', '))}</li>`).join('') +
    (v.players.length < MAX_PLAYERS ? `<li class="empty">${v.players.length < MIN_PLAYERS ? '친구를 기다리는 중' : `${MAX_PLAYERS}명까지 함께해요`}</li>` : '');
  $('[data-level]')!.hidden = v.settings.mode === 'sketch';
  app.querySelectorAll<HTMLInputElement>('[name=level], [name=mode]').forEach((input) => {
    input.checked = input.value === v.settings[input.name as 'level' | 'mode'];
    input.disabled = !host;
  });
  const timed = $<HTMLInputElement>('[data-timed]')!;
  timed.checked = v.settings.timed;
  timed.disabled = !host;
  const start = $<HTMLButtonElement>('[data-start]')!;
  const here = v.players.filter((p) => p.online).length;
  const enough = v.solo || here >= MIN_PLAYERS;
  start.disabled = !host || !enough;
  start.textContent = !enough ? '두 명이 모이면 시작할 수 있어요' : host ? (here > MIN_PLAYERS || (!v.solo && here < v.players.length) ? `${here}명이서 시작하기` : '시작하기') : '방장이 시작하기를 기다려요';
}

const bar = (v: GameView, role: string) =>
  `<header class="bar">${exits()}<p><b>${v.round + 1}/${ROUNDS}</b> ${role}</p><time data-clock hidden></time></header>`;

const SURPRISE = {
  epic: { name: '갑자기 대작이에요!', note: '선도 많고 배경도 있어요. 똑같이 그리기는 어려우니 큰 것부터 골라서 설명해 보세요.' },
  master: { name: '갑자기 명작이에요!', note: '그림체부터 완전히 달라요. 명암까지 다 옮길 수는 없으니 큰 덩어리부터 설명해 보세요.' },
};

function mountDescriber(v: GameView): void {
  const { title, forbidden } = v.describing!;
  app.className = 'play describer';
  const role = v.solo ? '원본 보기' : '내가 설명할 차례';
  const surprise = v.epic && SURPRISE[v.epic];
  const epicNote = surprise ? `<p>${surprise.note}${v.clock ? ' 이번만 5분을 드려요.' : ''}</p>` : '';
  if (!v.opened) {
    app.innerHTML = `${bar(v, role)}
      <main class="cover paper">${v.solo ? `<h2>${surprise ? surprise.name : '잘 보고 기억해 주세요'}</h2>${epicNote}` + '<p>둘이 할 때는 이 그림을 말로만 설명해요.<br />소리 내어 설명해 봐도 좋아요.</p>' : `<h2>${surprise ? surprise.name : '나만 보는 그림이에요'}</h2>${epicNote}` + '<p>상대에게 화면이 보이지 않게 ' + (matchMedia(WIDE).matches ? '돌려 놓고' : '들고') + ' 펼쳐 주세요.<br />손짓은 안 되고, 말로만 설명해요.</p>'}<button type="button" class="primary" data-open>그림 펼치기</button></main>`;
    $('[data-open]')!.addEventListener('click', () => send({ t: 'open' }));
  } else {
    app.innerHTML = `${bar(v, role)}
      <main><h2 class="title">${title}</h2>
      <div class="board"><div class="paper">${original(v.describing!, { label: `원본 그림: ${title}`, grid: true })}</div></div>
      <section class="forbidden"><h3>말하면 안 돼요</h3><ul>${forbidden.map((w) => `<li>${w}</li>`).join('')}</ul></section>
      ${v.solo ? '<button type="button" class="primary" data-cover>덮고 만들기</button>' : '<p class="status" data-status></p>'}</main>`;
    $('[data-cover]')?.addEventListener('click', () => send({ t: 'cover', round: view!.round }));
  }
  $('[data-exit]')!.addEventListener('click', leave);
}

function mountDrawer(v: GameView): void {
  const sketch = v.settings.mode === 'sketch';
  revealing = -1;
  app.className = 'play drawer';
  app.innerHTML = `${bar(v, `${v.solo ? '기억해서' : '듣고 똑같이'} ${sketch ? '그리기' : '만들기'}`)}<main></main>${v.solo ? '<button type="button" class="quiet peek" data-peek>원본 다시 보기</button>' : ''}<p class="status" data-status hidden></p>
    <footer><button type="button" class="alarm" data-words>금지어 들었어요</button><button type="button" class="primary" data-done>${sketch ? '다 그렸어요' : '다 만들었어요'}</button></footer>`;
  const hint = (v.epic ? `${SURPRISE[v.epic].name}<br />` : '') + (v.solo ? '기억을 떠올리면서' : '설명을 들으면서');
  pad = sketch
    ? new Sketch(inks.get(`${v.round}:${v.seat}`) ?? [], changed, () => toast('도화지가 꽉 찼어요. 되돌리기로 자리를 만들어 주세요'), hint)
    : new Editor(v.drawing!.pieces, changed, hint);
  $('main')!.appendChild(pad.el);
  $('[data-exit]')!.addEventListener('click', leave);
  $('[data-peek]')?.addEventListener('click', () => {
    const { describing } = view!;
    openSheet(`<h2>${describing!.title}</h2><div class="paper">${original(describing!, { label: '원본', grid: true })}</div><button type="button" class="primary" data-close>덮고 계속하기</button>`);
  });
  $('[data-words]')!.addEventListener('click', () => {
    const { words } = view!.drawing!;
    openSheet(`<h2>어떤 말을 들었나요?</h2><p>진짜 금지어는 이 중 3개예요. 결과에서 공개돼요.</p><div class="words">${words.map((w) => `<button type="button" data-word="${w}">${w}</button>`).join('')}</div><button type="button" data-close>닫기</button>`);
    sheet.querySelectorAll<HTMLButtonElement>('[data-word]').forEach((b) =>
      b.addEventListener('click', () => {
        const { round, drawing } = view!;
        const before = drawing!.taps;
        if (!send({ t: 'tap', round, word: b.dataset.word! })) return toast('연결이 끊겨 기록하지 못했어요');
        closeSheet();
        play('buzz');
        // 5초 안에 같은 낱말을 또 누르면 서버가 1회로 친다. 그때 취소하면 앞의 기록이 지워지므로 확인하고 보여 준다.
        window.setTimeout(() => {
          if (view?.phase !== 'draw' || !view.drawing) return;
          if (view.drawing.taps > before) toast(`"${b.dataset.word}" 기록했어요`, { label: '취소', run: () => send({ t: 'untap', round }) });
          else toast('방금 기록한 말이에요');
        }, 350);
      }),
    );
  });
  $('[data-done]')!.addEventListener('click', () => {
    const now = view!;
    if (now.players[now.seat].done) {
      send({ t: 'done', round: now.round, done: false });
      pad!.resend();
      flush();
      return;
    }
    // 마지막 사람이 끝내면 바로 공개된다.
    const last = others(now).every((p) => p.seat === now.describer || p.done);
    const blank = pad!.empty ? `아직 도화지가 비어 있어요.${sketch ? '' : ' 이대로면 0점이에요.'} ` : '';
    openSheet(`<h2>${last ? '원본을 공개할까요?' : sketch ? '다 그렸나요?' : '다 만들었나요?'}</h2><p>${blank}${last ? '공개하면 더 고칠 수 없어요.' : '모두 끝나면 원본을 공개해요. 그 전에는 다시 고칠 수 있어요.'}</p><div class="row"><button type="button" data-close>${sketch ? '더 그리기' : '더 만들기'}</button><button type="button" class="primary" data-reveal>${last ? '공개하기' : '다 했어요'}</button></div>`);
    $('[data-reveal]', sheet)!.addEventListener('click', () => {
      closeSheet();
      revealing = view!.round;
      reveal();
    });
  });
}

function patchStatus(v: GameView): void {
  const status = $('[data-status]');
  if (v.drawing) {
    const mine = v.players[v.seat].done;
    app.classList.toggle('finished', mine);
    $('.editor')!.toggleAttribute('inert', mine);
    $('[data-done]')!.textContent = mine ? '다시 고치기' : v.settings.mode === 'sketch' ? '다 그렸어요' : '다 만들었어요';
    const left = others(v).filter((p) => p.seat !== v.describer && !p.done).map((p) => nameOf(v, p.seat));
    status!.hidden = v.players.length < 3;
    status!.textContent = mine ? `${left.join(', ')} 기다리는 중` : left.length < v.players.length - 2 ? `${v.players.length - 1}명 중 ${v.players.filter((p) => p.done).length}명이 끝냈어요` : `${v.players.length - 1}명이 같은 설명을 듣고 있어요`;
    return;
  }
  if (status)
    status.textContent = others(v)
      .map((p) => `${nameOf(v, p.seat)}: ${!p.online ? '연결 끊김' : p.done ? '다 했어요' : v.settings.mode === 'sketch' ? '그리는 중' : '만드는 중'}`)
      .join(', ');
}

/** 남은 시간은 서버가 준 값에서 직접 세어 내려간다. */
function tickClock(): void {
  const el = $('[data-clock]');
  if (!el || !view) return ticking(false);
  const { clock } = view;
  // 시계 소리는 설명하는 사람의 폰에서만 난다. 여러 대가 어긋나게 째깍거리지 않는다.
  ticking(!!clock?.running && clock.stage === 'last' && !!view.describing);
  el.hidden = !clock;
  if (!clock) return;
  const seconds = Math.ceil(Math.max(0, clock.remainingMs - (clock.running ? Date.now() - viewAt : 0)) / 1000);
  el.textContent = clock.stage === 'last' ? `마무리 ${seconds}초` : `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, '0')}`;
  // 손을 떼지 않은 채 끝나도 그리던 것까지 들어가게 한다.
  if (clock.stage === 'last' && clock.running && seconds <= 1 && pad) {
    pad.settle();
    flush();
  }
  el.classList.toggle('last', clock.stage === 'last');
  el.classList.toggle('stopped', !clock.running);
  if (clock.stage === 'last' && closing !== view.round + 1) {
    closing = view.round + 1;
    toast('시간이 다 됐어요. 마무리 20초를 드려요');
    play('bell');
  }
  if (clock.stage === 'main') closing = 0;
}
setInterval(tickClock, 250);

const PARTS = [
  ['position', '위치'],
  ['rotation', '회전'],
  ['size', '크기'],
  ['color', '색'],
  ['order', '겹침 순서'],
] as const;

function worstLine(r: ResultView, entry: ResultView['entries'][number]): string {
  const { worst, pieces } = entry.scored!;
  if (worst === null) return '어긋난 조각이 하나도 없어요!';
  const p = pieces[worst];
  const name = describe(r.source[worst]);
  if (p.drawn === null) return `빠졌거나 너무 먼 조각: <b>${name}</b>`;
  const wrong = [...(p.sameShape ? [] : ['모양']), ...PARTS.filter(([key]) => p[key] < 0.95).map(([, label]) => label)];
  return `가장 많이 어긋난 조각: <b>${name}</b>${wrong.length ? ` (${wrong.join(', ')})` : ''}`;
}

const original = (r: { pieces?: Piece[]; source?: Piece[]; svg?: string }, options: { label?: string; grid?: boolean; extra?: string } = {}) =>
  r.svg ? sketchPicture(r.svg, options) : picture(r.source ?? r.pieces ?? [], options);
/** 손그림은 자리만 잡아 두고 fillInks에서 그린다. */
const artwork = (r: ResultView, round: number, entry: EntryView, options: { label?: string; extra?: string } = {}) =>
  r.svg ? `<canvas class="picture" width="800" height="1000" data-ink="${round}:${entry.seat}" role="img" aria-label="${options.label ?? ''}"></canvas>` : picture(entry.pieces, options);
function fillInks(root: HTMLElement): void {
  root.querySelectorAll<HTMLCanvasElement>('[data-ink]').forEach((canvas) => paint(canvas, inks.get(canvas.dataset.ink!) ?? []));
}

const finalOf = (entry: EntryView) => entry.final ?? 0;
const best = (r: ResultView) => r.entries.reduce((a, b) => (finalOf(b) > finalOf(a) ? b : a));
const chosenEntry = (r: ResultView) => r.entries.find((e) => e.seat === chosen) ?? r.entries[0];

function mountResult(v: GameView, r: ResultView): void {
  rememberPicture(r.key);
  // 만든 사람은 자기 그림부터, 설명한 사람은 가장 닮은 그림부터 본다.
  chosen = (r.entries.find((e) => e.seat === v.seat) ?? best(r)).seat;
  app.className = 'result';
  app.innerHTML = `${bar(v, '결과')}
    <main>
      <h2 class="title">${r.title}</h2>
      ${
        r.entries.length > 1
          ? `<ul class="strip">${r.entries.map((e) => `<li><button type="button" data-entry="${e.seat}"><span class="paper">${artwork(r, v.round, e)}</span><b>${nameOf(v, e.seat)}</b><small data-label="${e.seat}"></small></button></li>`).join('')}</ul>`
          : ''
      }
      <section class="detail" data-detail></section>
      <p class="said">금지어: ${r.forbidden.map((w) => `<b>${w}</b>`).join(', ')}<br />${r.said.length ? r.said.map((s) => `"${s.word}" ${s.count}번`).join(', ') + ' 말했어요.' : '한 번도 말하지 않았어요.'}</p>
    </main>
    <footer><p data-ready></p><button type="button" class="primary" data-next>${v.round + 1 < ROUNDS ? '다음 라운드' : '전시회 보기'}</button></footer>`;
  $('[data-exit]')!.addEventListener('click', leave);
  $('[data-next]')!.addEventListener('click', () => send({ t: 'next', round: view!.round }));
  app.querySelectorAll<HTMLButtonElement>('[data-entry]').forEach((b) =>
    b.addEventListener('click', () => {
      chosen = Number(b.dataset.entry);
      mountDetail(view!, view!.result!);
      patchResult(view!, view!.result!);
    }),
  );
  mountDetail(v, r);
}

/** 고른 한 사람의 그림을 원본과 비교한다. */
function mountDetail(v: GameView, r: ResultView): void {
  const entry = chosenEntry(r);
  const { scored, pieces } = entry;
  const worst = scored && scored.worst !== null ? scored.pieces[scored.worst] : null;
  const sourceRing = worst ? ring(r.source[scored!.worst!]) : '';
  const drawnRing = worst && worst.drawn !== null ? ring(pieces[worst.drawn]) : '';
  const over = !scored;
  $('[data-detail]')!.innerHTML = `
      ${scored ? '<p class="score" data-score></p>' : ''}
      <div class="tabs" role="group" aria-label="보는 방법"><button type="button" data-mode="side" aria-pressed="${!over}">나란히 보기</button><button type="button" data-mode="over" aria-pressed="${over}">겹쳐 보기</button></div>
      <div class="side" data-side ${over ? 'hidden' : ''}>
        <figure><div class="paper">${original(r, { extra: sourceRing, label: '원본' })}</div><figcaption>원본</figcaption></figure>
        <figure><div class="paper">${artwork(r, v.round, entry, { extra: drawnRing, label: '만든 그림' })}</div><figcaption>${nameOf(v, entry.seat)}의 그림</figcaption></figure>
      </div>
      <div class="over" data-over ${over ? '' : 'hidden'}>
        <div class="paper stack"><div data-bottom>${original(r, { label: '원본' })}</div><div data-top>${artwork(r, v.round, entry, { label: '만든 그림' })}</div></div>
        <label><span>원본</span><input type="range" min="0" max="100" value="50" aria-label="겹쳐 보는 정도" data-blend /><span>${scored ? '만든 그림' : '따라 그린 그림'}</span></label>
      </div>
      ${
        scored
          ? `<p class="worst">${worstLine(r, entry)}${scored.extra ? `<br />원본에 없는 조각이 ${scored.extra}개 있어요` : ''}</p>
      <dl class="parts">${PARTS.map(([key, label]) => `<div><dt>${label}</dt><dd><i style="width:${scored.parts[key]}%"></i></dd><dd>${scored.parts[key]}</dd></div>`).join('')}</dl>`
          : `<section class="rating"><h3>얼마나 닮았는지 ${v.solo ? '' : '의논해서 '}별점을 골라 주세요</h3>
        <div role="group" aria-label="별점">${Array.from({ length: STARS.max }, (_, i) => `<button type="button" data-star="${i + 1}" aria-label="별 ${i + 1}개"><svg viewBox="0 0 48 48" aria-hidden="true"><path d="M24 5l5.800 12.400 13.400 1.700-9.900 9.300 2.600 13.400L24 35.200 12.100 41.800l2.600-13.400-9.900-9.300 13.400-1.700z"/></svg></button>`).join('')}</div>
        <p class="score" data-score></p></section>`
      }`;
  fillInks(app);
  app.querySelectorAll<HTMLButtonElement>('[data-star]').forEach((b) =>
    b.addEventListener('click', () => send({ t: 'star', round: view!.round, seat: entry.seat, stars: Number(b.dataset.star) })),
  );
  const [top, bottom] = [$('[data-top]')!, $('[data-bottom]')!];
  const blend = $<HTMLInputElement>('[data-blend]')!;
  const mix = () => {
    const t = Number(blend.value) / 100;
    top.style.opacity = String(scored ? t : Math.min(1, t * 2));
    // 손그림은 선뿐이라 원본을 그대로 두면 사라지지 않는다. 반대쪽 끝에서는 원본도 흐려진다.
    bottom.style.opacity = String(scored ? 1 : Math.min(1, (1 - t) * 2));
  };
  blend.addEventListener('input', mix);
  mix();
  app.querySelectorAll<HTMLButtonElement>('[data-mode]').forEach((b) =>
    b.addEventListener('click', () => {
      const over = b.dataset.mode === 'over';
      $('[data-over]')!.hidden = !over;
      $('[data-side]')!.hidden = over;
      app.querySelectorAll('[data-mode]').forEach((m) => m.setAttribute('aria-pressed', String(m === b)));
    }),
  );
}

function patchResult(v: GameView, r: ResultView): void {
  const entry = chosenEntry(r);
  for (const e of r.entries) {
    const label = $(`[data-label="${e.seat}"]`);
    if (label) label.textContent = e.final === null ? '별점 없음' : scoreLabel(e);
    $(`[data-entry="${e.seat}"]`)?.setAttribute('aria-pressed', String(e.seat === entry.seat));
  }
  const base = entry.scored?.score ?? (entry.stars ?? 0) * STARS.worth;
  $('[data-score]')!.innerHTML =
    entry.final === null
      ? `<small class="hint">별 하나에 ${STARS.worth}점이에요.${v.solo ? '' : ' 한 사람이 누르면 모두의 화면에 보여요.'}${r.penalty ? ` 금지어 ${r.penalty / FORBIDDEN.penalty}번으로 ${r.penalty}점이 깎여요.` : ''}</small>`
      : `<strong>${entry.final}</strong>점${r.penalty ? `<small>${base}점에서 금지어 ${r.penalty}점 감점</small>` : ''}`;
  app.querySelectorAll<HTMLButtonElement>('[data-star]').forEach((b) => {
    b.classList.toggle('on', Number(b.dataset.star) <= (entry.stars ?? 0));
    b.setAttribute('aria-pressed', String(Number(b.dataset.star) === entry.stars));
  });
  const mine = v.players[v.seat].ready;
  const rated = r.entries.filter((e) => e.final !== null).length;
  const unrated = rated < r.entries.length;
  $<HTMLButtonElement>('[data-next]')!.disabled = mine || unrated;
  const waiting = others(v).filter((p) => !p.ready && (p.online || v.players.length < 3)).map((p) => nameOf(v, p.seat));
  $('[data-ready]')!.textContent = unrated ? (r.entries.length > 1 ? `모든 그림에 별점을 주면 넘어갈 수 있어요 (${rated}/${r.entries.length})` : '별점을 고르면 넘어갈 수 있어요') : mine ? `${waiting.join(', ')} 기다리는 중` : v.players.length > 2 ? (v.players.some((p) => p.ready) ? `${v.players.filter((p) => p.ready).length}명이 준비됐어요` : '') : waiting.length || v.solo ? '' : '상대는 준비됐어요';
}

const scoreLabel = (entry: EntryView) => `${entry.stars ? `별 ${entry.stars}개, ` : ''}${finalOf(entry)}점`;

function finale(average: number, players: number): string {
  if (average >= 90) return players < 2 ? '눈으로 사진을 찍는 게 분명한 사람' : players > 2 ? '눈을 나눠 낀 게 분명한 사람들' : '눈을 바꿔 낀 게 분명한 두 사람';
  if (average >= 70) return players < 2 ? '기억이 꽤 또렷한 화실' : '말이 꽤 잘 통하는 화실';
  if (average >= 45) return '원작보다 재미있어진 전시회';
  return '아무도 못 말리는 새로운 화풍';
}

function mountGallery(v: GameView, rounds: ResultView[]): void {
  rounds.forEach((r) => rememberPicture(r.key));
  const average = Math.round(rounds.reduce((sum, r) => sum + finalOf(best(r)), 0) / rounds.length);
  app.className = 'gallery';
  app.innerHTML = `
    <main>
      <header>${exits()}</header>
      <h1>${finale(average, v.players.length)}</h1>
      <p class="score">평균 <strong>${average}</strong>점${v.players.length > 2 ? '<small class="hint">라운드마다 가장 닮은 그림을 걸었어요</small>' : ''}</p>
      <ol class="wall">${rounds
        .map(
          (r, i) => `<li><button type="button" data-round="${i}" aria-label="${r.title}, ${scoreLabel(best(r))}, 크게 보기">
            <span class="frame"><span class="paper">${artwork(r, i, best(r))}</span><span class="paper mini">${original(r)}</span></span>
            <b>${r.title}</b><small>${scoreLabel(best(r))}</small></button></li>`,
        )
        .join('')}</ol>
    </main>
    <footer><button type="button" data-save disabled>이미지로 저장</button><button type="button" class="primary" data-again>한 판 더</button></footer>`;
  $('[data-exit]')!.addEventListener('click', leave);
  $('[data-again]')!.addEventListener('click', () => send({ t: 'again' }));
  app.querySelectorAll<HTMLButtonElement>('[data-round]').forEach((b) =>
    b.addEventListener('click', () => {
      const r = rounds[Number(b.dataset.round)];
      openSheet(`<h2>${r.title}</h2><div class="side"><figure><div class="paper">${original(r, { label: '원본' })}</div><figcaption>원본</figcaption></figure>${[...r.entries].sort((a, b) => finalOf(b) - finalOf(a)).map((e) => `<figure><div class="paper">${artwork(r, Number(b.dataset.round), e, { label: '만든 그림' })}</div><figcaption>${nameOf(v, e.seat)}${r.entries.length > 1 ? ` ${finalOf(e)}점` : '의 그림'}</figcaption></figure>`).join('')}</div><button type="button" data-close>닫기</button>`);
      fillInks(sheet);
    }),
  );
  fillInks(app);
  // 아이폰은 누른 직후에만 공유 창을 열 수 있어서 이미지를 미리 만들어 둔다.
  const save = $<HTMLButtonElement>('[data-save]')!;
  galleryImage(rounds.map((r, i) => ({ title: r.title, label: scoreLabel(best(r)), source: r.svg ?? r.source, art: r.svg ? (inks.get(`${i}:${best(r).seat}`) ?? []) : best(r).pieces, sketch: !!r.svg })), finale(average, v.players.length), average).then(
    (blob) => {
      save.disabled = false;
      save.addEventListener('click', () => void saveImage(blob, toast));
    },
    () => (save.textContent = '이미지를 만들지 못했어요'),
  );
}

/* ---------- 시작 ---------- */

const invited = new URLSearchParams(location.search).get('room');
if (invited) history.replaceState(null, '', '/');
const resume = invited && /^[1-9]\d{3}$/.test(invited) ? invited : currentRoom();
if (resume) enter(resume);
else home();
