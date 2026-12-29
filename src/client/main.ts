import '@fontsource/gaegu/korean-700.css';
import '@fontsource/gaegu/latin-700.css';
import '@fontsource/gowun-dodum/korean-400.css';
import '@fontsource/gowun-dodum/latin-400.css';
import './style.css';
import { CHARACTERS } from '../shared/characters';
import { LEVELS, MIN_PLAYERS, ROUNDS, type Level } from '../shared/config';
import type { ClientMessage, GameView, RefuseReason, ResultView, ServerMessage } from '../shared/protocol';
import { describe, type Piece } from '../shared/shapes';
import { Editor } from './editor';
import { galleryImage, saveImage } from './gallery';
import { connect, currentRoom, forgetCurrent, forgetLast, lastRoom, remember, rememberPicture, type Link } from './net';
import { inkDefs, picture, ring } from './render';

const $ = <T extends HTMLElement = HTMLElement>(selector: string, root: Pick<ParentNode, 'querySelector'> = document) => root.querySelector<T>(selector);
const app = $('#app')!;
const notice = $('#notice')!;
const sheet = $('#sheet')!;
const toastBox = $('#toast')!;
$('#ink')!.innerHTML = inkDefs();

let link: Link | null = null;
let view: GameView | null = null;
let viewAt = 0;
let connected = false;
let screen = '';
let editor: Editor | null = null;
let unsent = false;
let sendTimer = 0;
/** 공개하기를 눌렀지만 끊겨서 아직 전하지 못한 라운드 */
let revealing = -1;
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
});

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
  editor = null;
  screen = 'home';
  notice.hidden = true;
  closeSheet();
  const last = lastRoom();
  app.className = 'home';
  app.innerHTML = `
    <main>
      <div class="hero" aria-hidden="true">
        <figure class="paper">${picture(HERO)}</figure>
        <figure class="paper">${picture(HERO_COPY)}</figure>
      </div>
      <h1>말로 그리는<br />그림</h1>
      <p class="lead">한 사람은 그림을 보고 말로 설명해요.<br />다른 사람은 듣기만 하고 똑같이 만들어요.</p>
      ${message ? `<p class="message" role="alert">${message}</p>` : ''}
      ${last ? `<button type="button" class="primary" data-last>${last}번 방 이어하기</button>` : ''}
      <button type="button" class="${last ? '' : 'primary'}" data-create>방 만들기</button>
      <form>
        <label for="code">방 번호를 받았다면</label>
        <div><input id="code" inputmode="numeric" autocomplete="off" maxlength="4" pattern="[1-9][0-9]{3}" placeholder="0000" required /><button type="submit">들어가기</button></div>
      </form>
    </main>`;
  $('[data-last]')?.addEventListener('click', () => enter(last!));
  $('[data-create]')!.addEventListener('click', async (e) => {
    const button = e.currentTarget as HTMLButtonElement;
    button.disabled = true;
    try {
      const response = await fetch('/api/rooms', { method: 'POST' });
      if (!response.ok) throw new Error();
      const { code, token } = (await response.json()) as { code: string; token: string };
      remember(code, token);
      enter(code);
    } catch {
      home('방을 만들지 못했어요. 인터넷 연결을 확인하고 다시 눌러 주세요.');
    }
  });
  $('form')!.addEventListener('submit', (e) => {
    e.preventDefault();
    enter($<HTMLInputElement>('#code')!.value);
  });
}

const REFUSED: Record<RefuseReason, string> = {
  missing: '없는 방이에요. 번호를 다시 확인해 주세요.',
  full: '이미 사람이 다 찬 방이에요.',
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
    // 끊기기 직전에 보낸 그림은 사라졌을 수 있으니 한 번 더 보낸다.
    if (editor) unsent = true;
    return;
  }
  view = message.view;
  viewAt = Date.now();
  render(view);
}

/* ---------- 그림 보내기 ---------- */

/** 아직 보내지 못한 그림을 보낸다. 끊겨 있으면 다시 이어졌을 때 보낸다. */
function flush(): void {
  clearTimeout(sendTimer);
  if (!unsent || !editor || view?.phase !== 'draw') return;
  if (send({ t: 'draw', round: view.round, pieces: editor.pieces })) unsent = false;
}
function reveal(): void {
  flush();
  if (!view || revealing !== view.round) return;
  if (!unsent && send({ t: 'done', round: view.round, done: true })) revealing = -1;
  else toast('다시 이어지면 바로 공개할게요');
}
function changed(): void {
  unsent = true;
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
  else if (gone.length) html = `<span>${gone.map((p) => nameOf(view!, p.seat)).join(', ')} 연결이 끊겼어요. 돌아오면 이어서 할 수 있어요.</span>`;
  notice.hidden = !html;
  if (notice.dataset.html === html) return;
  notice.dataset.html = html;
  notice.innerHTML = html;
  $('[data-yes]', notice)?.addEventListener('click', () => send({ t: 'admit', ok: true }));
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
      editor = null;
      unsent = false;
    }
    window.scrollTo(0, 0);
    if (v.phase === 'lobby') mountLobby();
    else if (v.phase === 'result') mountResult(v, v.result!);
    else if (v.phase === 'gallery') mountGallery(v, v.gallery!);
    else if (drawing) mountDrawer(v);
    else mountDescriber(v);
  } else if (drawing) reveal();
  if (v.phase === 'lobby') patchLobby(v);
  if (v.phase === 'draw') patchStatus(v);
  if (v.phase === 'result') patchNext(v);
  showNotice();
  tickClock();
  void keepAwake();
}

function leave(): void {
  const lobby = view?.phase === 'lobby';
  openSheet(`<h2>방에서 나갈까요?</h2><p>${lobby ? '방 번호로 다시 들어올 수 있어요.' : '첫 화면의 이어하기로 같은 자리에 돌아올 수 있어요.'}</p><div class="row"><button type="button" data-close>계속하기</button><button type="button" class="primary" data-leave>나가기</button></div>`);
  $('[data-leave]', sheet)!.addEventListener('click', () => {
    flush();
    send({ t: 'leave' });
    if (lobby) forgetLast();
    goHome();
  });
}

const badge = (character: number, note = '') =>
  `<span class="who" style="--c:${CHARACTERS[character].color}"><i aria-hidden="true"></i><b>${CHARACTERS[character].name}</b>${note ? `<small>${note}</small>` : ''}</span>`;

function mountLobby(): void {
  app.className = 'lobby';
  app.innerHTML = `
    <main>
      <header><button type="button" class="quiet" data-exit>나가기</button></header>
      <section class="ticket paper"><p>방 번호</p><strong data-code></strong><button type="button" data-invite>초대 링크 보내기</button></section>
      <ul class="people" data-people></ul>
      <fieldset data-level><legend>난이도</legend>
        ${(Object.keys(LEVELS) as Level[]).map((l) => `<label><input type="radio" name="level" value="${l}" /><span><b>${LEVELS[l].label}</b><small>${LEVELS[l].hint}</small></span></label>`).join('')}
      </fieldset>
      <label class="switch"><input type="checkbox" data-timed /><span><b>3분 모드</b><small>시간이 다 되면 마무리 20초를 더 줘요</small></span></label>
      <ol class="rules">
        <li>설명하는 사람만 원본을 봐요. 손짓하거나 화면을 보여주면 안 돼요.</li>
        <li>금지어를 말하면 한 번에 5점이 깎여요. 듣는 사람이 눌러서 기록해요.</li>
        <li>질문은 마음껏 해도 돼요. ${ROUNDS}라운드 동안 번갈아 설명해요.</li>
      </ol>
      <footer><button type="button" class="primary" data-start></button></footer>
    </main>`;
  $('[data-exit]')!.addEventListener('click', leave);
  $('[data-invite]')!.addEventListener('click', invite);
  $('[data-start]')!.addEventListener('click', () => send({ t: 'start' }));
  app.querySelectorAll<HTMLInputElement>('fieldset input, .switch input').forEach((input) =>
    input.addEventListener('change', () =>
      send({
        t: 'settings',
        settings: { level: $<HTMLInputElement>('[name=level]:checked')!.value as Level, timed: $<HTMLInputElement>('[data-timed]')!.checked },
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
  const host = v.seat === 0;
  $('[data-code]')!.textContent = v.code;
  $('[data-people]')!.innerHTML =
    v.players.map((p, i) => `<li class="${p.online ? '' : 'off'}">${badge(p.character, [i === v.seat ? '나' : '', i === 0 ? '방장' : '', p.online ? '' : '연결 끊김'].filter(Boolean).join(', '))}</li>`).join('') +
    (v.players.length < MIN_PLAYERS ? '<li class="empty">친구를 기다리는 중</li>' : '');
  app.querySelectorAll<HTMLInputElement>('[name=level]').forEach((input) => {
    input.checked = input.value === v.settings.level;
    input.disabled = !host;
  });
  const timed = $<HTMLInputElement>('[data-timed]')!;
  timed.checked = v.settings.timed;
  timed.disabled = !host;
  const start = $<HTMLButtonElement>('[data-start]')!;
  const enough = v.players.length >= MIN_PLAYERS && v.players.every((p) => p.online);
  start.disabled = !host || !enough;
  start.textContent = !enough ? '두 명이 모이면 시작할 수 있어요' : host ? '시작하기' : '방장이 시작하기를 기다려요';
}

const bar = (v: GameView, role: string) =>
  `<header class="bar"><button type="button" class="quiet" data-exit>나가기</button><p><b>${v.round + 1}/${ROUNDS}</b> ${role}</p><time data-clock hidden></time></header>`;

function mountDescriber(v: GameView): void {
  const { title, pieces, forbidden } = v.describing!;
  app.className = 'play describer';
  if (!v.opened) {
    app.innerHTML = `${bar(v, '내가 설명할 차례')}
      <main class="cover paper"><h2>나만 보는 그림이에요</h2><p>상대에게 화면이 보이지 않게 들고 펼쳐 주세요.<br />손짓은 안 되고, 말로만 설명해요.</p><button type="button" class="primary" data-open>그림 펼치기</button></main>`;
    $('[data-open]')!.addEventListener('click', () => send({ t: 'open' }));
  } else {
    app.innerHTML = `${bar(v, '내가 설명할 차례')}
      <main><h2 class="title">${title}</h2>
      <div class="paper board">${picture(pieces, { label: `원본 그림: ${title}`, grid: true })}</div>
      <section class="forbidden"><h3>말하면 안 돼요</h3><ul>${forbidden.map((w) => `<li>${w}</li>`).join('')}</ul></section>
      <p class="status" data-status></p></main>`;
  }
  $('[data-exit]')!.addEventListener('click', leave);
}

function mountDrawer(v: GameView): void {
  revealing = -1;
  app.className = 'play drawer';
  app.innerHTML = `${bar(v, '듣고 똑같이 만들기')}<main></main>
    <footer><button type="button" class="alarm" data-words>금지어 들었어요</button><button type="button" class="primary" data-done>다 만들었어요</button></footer>`;
  unsent = false;
  editor = new Editor(v.drawing!.pieces, changed);
  $('main')!.appendChild(editor.el);
  $('[data-exit]')!.addEventListener('click', leave);
  $('[data-words]')!.addEventListener('click', () => {
    const { words } = view!.drawing!;
    openSheet(`<h2>어떤 말을 들었나요?</h2><p>진짜 금지어는 이 중 3개예요. 결과에서 공개돼요.</p><div class="words">${words.map((w) => `<button type="button" data-word="${w}">${w}</button>`).join('')}</div><button type="button" data-close>닫기</button>`);
    sheet.querySelectorAll<HTMLButtonElement>('[data-word]').forEach((b) =>
      b.addEventListener('click', () => {
        const { round, drawing } = view!;
        const before = drawing!.taps;
        if (!send({ t: 'tap', round, word: b.dataset.word! })) return toast('연결이 끊겨 기록하지 못했어요');
        closeSheet();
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
    openSheet(`<h2>원본을 공개할까요?</h2><p>${editor!.pieces.length ? '공개하면 더 고칠 수 없어요.' : '아직 도화지가 비어 있어요. 이대로면 0점이에요.'}</p><div class="row"><button type="button" data-close>더 만들기</button><button type="button" class="primary" data-reveal>공개하기</button></div>`);
    $('[data-reveal]', sheet)!.addEventListener('click', () => {
      closeSheet();
      revealing = view!.round;
      reveal();
    });
  });
}

function patchStatus(v: GameView): void {
  const status = $('[data-status]');
  if (status)
    status.textContent = others(v)
      .map((p) => `${nameOf(v, p.seat)}: ${!p.online ? '연결 끊김' : p.done ? '다 만들었어요' : '만드는 중'}`)
      .join(', ');
}

/** 남은 시간은 서버가 준 값에서 직접 세어 내려간다. */
function tickClock(): void {
  const el = $('[data-clock]');
  if (!el || !view) return;
  const { clock } = view;
  el.hidden = !clock;
  if (!clock) return;
  const seconds = Math.ceil(Math.max(0, clock.remainingMs - (clock.running ? Date.now() - viewAt : 0)) / 1000);
  el.textContent = clock.stage === 'last' ? `마무리 ${seconds}초` : `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, '0')}`;
  el.classList.toggle('last', clock.stage === 'last');
  el.classList.toggle('stopped', !clock.running);
  if (clock.stage === 'last' && closing !== view.round + 1) {
    closing = view.round + 1;
    toast('시간이 다 됐어요. 마무리 20초를 드려요');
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
  const { worst, pieces } = entry.scored;
  if (worst === null) return '어긋난 조각이 하나도 없어요!';
  const p = pieces[worst];
  const name = describe(r.source[worst]);
  if (p.drawn === null) return `빠졌거나 너무 먼 조각: <b>${name}</b>`;
  const wrong = [...(p.sameShape ? [] : ['모양']), ...PARTS.filter(([key]) => p[key] < 0.95).map(([, label]) => label)];
  return `가장 많이 어긋난 조각: <b>${name}</b>${wrong.length ? ` (${wrong.join(', ')})` : ''}`;
}

function mountResult(v: GameView, r: ResultView): void {
  rememberPicture(r.key);
  const entry = r.entries.find((e) => e.seat === v.seat) ?? r.entries[0];
  const { scored, final, pieces } = entry;
  const worst = scored.worst === null ? null : scored.pieces[scored.worst];
  const sourceRing = scored.worst === null ? '' : ring(r.source[scored.worst]);
  const drawnRing = worst?.drawn == null ? '' : ring(pieces[worst.drawn]);
  app.className = 'result';
  app.innerHTML = `${bar(v, '결과')}
    <main>
      <h2 class="title">${r.title}</h2>
      <p class="score"><strong>${final}</strong>점${r.penalty ? `<small>${scored.score}점에서 금지어 ${r.penalty}점 감점</small>` : ''}</p>
      <div class="tabs" role="group" aria-label="보는 방법"><button type="button" data-mode="side" aria-pressed="true">나란히 보기</button><button type="button" data-mode="over" aria-pressed="false">겹쳐 보기</button></div>
      <div class="side" data-side>
        <figure><div class="paper">${picture(r.source, { extra: sourceRing, label: '원본' })}</div><figcaption>원본</figcaption></figure>
        <figure><div class="paper">${picture(pieces, { extra: drawnRing, label: '만든 그림' })}</div><figcaption>${nameOf(v, entry.seat)}의 그림</figcaption></figure>
      </div>
      <div class="over" data-over hidden>
        <div class="paper stack">${picture(r.source, { label: '원본' })}<div data-top>${picture(pieces, { label: '만든 그림' })}</div></div>
        <label><span>원본</span><input type="range" min="0" max="100" value="50" aria-label="겹쳐 보는 정도" data-blend /><span>만든 그림</span></label>
      </div>
      <p class="worst">${worstLine(r, entry)}${scored.extra ? `<br />원본에 없는 조각이 ${scored.extra}개 있어요` : ''}</p>
      <dl class="parts">${PARTS.map(([key, label]) => `<div><dt>${label}</dt><dd><i style="width:${scored.parts[key]}%"></i></dd><dd>${scored.parts[key]}</dd></div>`).join('')}</dl>
      <p class="said">금지어: ${r.forbidden.map((w) => `<b>${w}</b>`).join(', ')}<br />${r.said.length ? r.said.map((s) => `"${s.word}" ${s.count}번`).join(', ') + ' 말했어요.' : '한 번도 말하지 않았어요.'}</p>
    </main>
    <footer><p data-ready></p><button type="button" class="primary" data-next>${v.round + 1 < ROUNDS ? '다음 라운드' : '전시회 보기'}</button></footer>`;
  $('[data-exit]')!.addEventListener('click', leave);
  $('[data-next]')!.addEventListener('click', () => send({ t: 'next', round: view!.round }));
  const top = $('[data-top]')!;
  const blend = $<HTMLInputElement>('[data-blend]')!;
  const mix = () => (top.style.opacity = String(Number(blend.value) / 100));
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

function patchNext(v: GameView): void {
  const mine = v.players[v.seat].ready;
  $<HTMLButtonElement>('[data-next]')!.disabled = mine;
  const waiting = others(v).filter((p) => !p.ready).map((p) => nameOf(v, p.seat));
  $('[data-ready]')!.textContent = mine ? `${waiting.join(', ')} 기다리는 중` : waiting.length < v.players.length - 1 ? '상대는 준비됐어요' : '';
}

const best = (r: ResultView) => r.entries.reduce((a, b) => (b.final > a.final ? b : a));

function finale(average: number): string {
  if (average >= 90) return '눈을 바꿔 낀 게 분명한 두 사람';
  if (average >= 70) return '말이 꽤 잘 통하는 화실';
  if (average >= 45) return '원작보다 재미있어진 전시회';
  return '아무도 못 말리는 새로운 화풍';
}

function mountGallery(v: GameView, rounds: ResultView[]): void {
  rounds.forEach((r) => rememberPicture(r.key));
  const average = Math.round(rounds.reduce((sum, r) => sum + best(r).final, 0) / rounds.length);
  app.className = 'gallery';
  app.innerHTML = `
    <main>
      <header><button type="button" class="quiet" data-exit>나가기</button></header>
      <h1>${finale(average)}</h1>
      <p class="score">평균 <strong>${average}</strong>점</p>
      <ol class="wall">${rounds
        .map(
          (r, i) => `<li><button type="button" data-round="${i}" aria-label="${r.title}, ${best(r).final}점, 크게 보기">
            <span class="frame"><span class="paper">${picture(best(r).pieces)}</span><span class="paper mini">${picture(r.source)}</span></span>
            <b>${r.title}</b><small>${best(r).final}점</small></button></li>`,
        )
        .join('')}</ol>
    </main>
    <footer><button type="button" data-save disabled>이미지로 저장</button><button type="button" class="primary" data-again>한 판 더</button></footer>`;
  $('[data-exit]')!.addEventListener('click', leave);
  $('[data-again]')!.addEventListener('click', () => send({ t: 'again' }));
  app.querySelectorAll<HTMLButtonElement>('[data-round]').forEach((b) =>
    b.addEventListener('click', () => {
      const r = rounds[Number(b.dataset.round)];
      openSheet(`<h2>${r.title}</h2><div class="side"><figure><div class="paper">${picture(r.source, { label: '원본' })}</div><figcaption>원본</figcaption></figure><figure><div class="paper">${picture(best(r).pieces, { label: '만든 그림' })}</div><figcaption>${nameOf(v, best(r).seat)}의 그림</figcaption></figure></div><button type="button" data-close>닫기</button>`);
    }),
  );
  // 아이폰은 누른 직후에만 공유 창을 열 수 있어서 이미지를 미리 만들어 둔다.
  const save = $<HTMLButtonElement>('[data-save]')!;
  galleryImage(rounds.map((r) => ({ title: r.title, score: best(r).final, source: r.source, pieces: best(r).pieces })), finale(average), average).then(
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
