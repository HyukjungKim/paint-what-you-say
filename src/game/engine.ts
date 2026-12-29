import { CLOCK, FORBIDDEN, LEVELS, MAX_PIECES, MIN_PLAYERS, MODES, ROUNDS, STARS } from '../shared/config';
import { INK_LIMIT, countPoints, parseStrokes, type Stroke } from '../shared/ink';
import type { Action, Epic, Phase, Scored, Settings } from '../shared/protocol';
import { parsePieces, type Piece } from '../shared/shapes';
import { generatePicture, type Picture } from './generate';
import { makeRng } from './rng';
import { scoreDrawing } from './score';
import { pickEpic, pickSketch } from './sketches';

export interface Hit {
  word: string;
  /** 처음 누른 자리 */
  by: number;
  at: number;
}

export interface Round {
  picture: Picture;
  /** 갑자기 나온 대작인지 */
  epic?: Epic | null;
  describer: number;
  opened: boolean;
  /** 혼자 할 때 원본을 덮고 만들기 시작했는지 */
  covered?: boolean;
  /** 자리 번호별 그림 */
  drawings: Record<number, Piece[]>;
  /** 자리 번호별 손그림 */
  inks: Record<number, Stroke[]>;
  /** 자리 번호별 별점 */
  stars: Record<number, number>;
  /** 결과에 나오는 자리. 공개할 때 정한다. */
  entrants: number[];
  hits: Hit[];
  scored: Record<number, Scored>;
}

export interface Clock {
  stage: 'main' | 'last';
  /** 멈춰 있을 때 남은 시간 */
  left: number;
  /** 흐르는 중이면 끝나는 시각 */
  endsAt: number | null;
}

export interface Game {
  /** 혼자 해 보는 방. 한 사람이 원본을 보고, 덮은 뒤 만든다. */
  solo?: boolean;
  phase: Phase;
  settings: Settings;
  /** 첫 라운드를 설명하는 자리 */
  first: number;
  rounds: Round[];
  /** 손그림에서 대작이 나올 라운드. 첫 라운드에는 나오지 않는다. */
  epicAt?: number;
  clock: Clock | null;
  done: number[];
  ready: number[];
  /** 최근에 나온 그림. 오래된 것부터 */
  recent: string[];
}

/** 혼자 할 때는 설명하는 자리가 없고, 한 자리가 만들기까지 한다. */
const NOBODY = -1;
export const minPlayers = (game: Game) => (game.solo ? 1 : MIN_PLAYERS);

export const newGame = (solo = false): Game => ({
  solo,
  phase: 'lobby',
  settings: { mode: 'pieces', level: 'easy', timed: false },
  first: 0,
  rounds: [],
  clock: null,
  done: [],
  ready: [],
  recent: [],
});

export const current = (game: Game): Round => game.rounds[game.rounds.length - 1];
export const drawersOf = (round: Round, players: number) => Array.from({ length: players }, (_, i) => i).filter((i) => i !== round.describer);

/** 같은 그림이 두 번 적히지 않게 하고, 최근 것을 뒤에 둔다. */
export function remember(game: Game, keys: readonly string[]): void {
  game.recent = [...game.recent.filter((k) => !keys.includes(k)), ...keys].slice(-300);
}

/** 접속해 있는 첫 번째 사람이 방장이다. 방장이 끊겨도 방이 멈추지 않는다. */
export const hostOf = (online: boolean[]) => Math.max(0, online.indexOf(true));
/** 두 명이면 서로를 기다린다. 세 명 이상이고 둘 넘게 남아 있으면 끊긴 사람 없이도 진행한다. */
const canGoOn = (online: boolean[]) => online.length > 2 && online.filter(Boolean).length >= MIN_PLAYERS;

function startRound(game: Game, online: boolean[], seed: number): void {
  const players = online.length;
  const { mode, level } = game.settings;
  if (!game.rounds.length) game.epicAt = 1 + Math.floor(makeRng(seed ^ 0x5bd1)() * (ROUNDS - 1));
  const rng = makeRng(seed);
  const { epic, picture } =
    mode === 'pieces'
      ? { epic: null, picture: generatePicture(rng, level, game.recent) }
      : game.rounds.length === game.epicAt
        ? pickEpic(rng, game.recent)
        : { epic: null, picture: pickSketch(rng, game.recent) };
  remember(game, [picture.key]);
  let describer = game.solo ? NOBODY : (game.first + game.rounds.length) % players;
  if (canGoOn(online)) while (!online[describer]) describer = (describer + 1) % players;
  game.rounds.push({ picture, epic, describer, opened: false, drawings: {}, inks: {}, stars: {}, entrants: [], hits: [], scored: {} });
  game.phase = 'draw';
  game.done = [];
  game.ready = [];
  game.clock = game.settings.timed ? { stage: 'main', left: epic ? CLOCK.epicMs : CLOCK.mainMs, endsAt: null } : null;
}

function reveal(game: Game, online: boolean[]): void {
  const round = current(game);
  const drawers = drawersOf(round, online.length);
  // 끊긴 채 아무것도 만들지 않은 사람은 결과에서 뺀다.
  const present = drawers.filter((s) => online[s] || round.drawings[s]?.length || round.inks[s]?.length);
  round.entrants = present.length ? present : drawers;
  for (const seat of round.entrants) {
    round.drawings[seat] ??= [];
    round.inks[seat] ??= [];
    // 손그림은 자동으로 채점하지 않고 함께 별점을 고른다.
    if (game.settings.mode === 'sketch') continue;
    round.scored[seat] = scoreDrawing(round.picture.pieces, round.drawings[seat]);
  }
  game.phase = 'result';
  game.clock = null;
  game.ready = [];
}

/** 끊긴 사람 때문에 막혀 있을 때만 건너뛸 수 있다. */
export function canSkip(game: Game, online: boolean[]): boolean {
  if (game.phase !== 'draw' || !canGoOn(online)) return false;
  const round = current(game);
  return !online[round.describer] || drawersOf(round, online.length).every((s) => !online[s] || game.done.includes(s));
}

/** 모두 준비됐으면 다음 라운드나 전시회로 넘어간다. */
function advance(game: Game, online: boolean[], seed: number): void {
  if (game.phase !== 'result' || !game.ready.length) return;
  const { entrants, stars } = current(game);
  if (game.settings.mode === 'sketch' && entrants.some((s) => !stars[s])) return;
  const goOn = canGoOn(online);
  if (online.some((on, s) => (on || !goOn) && !game.ready.includes(s))) return;
  if (game.rounds.length < ROUNDS) startRound(game, online, seed);
  else game.phase = 'gallery';
}

/** 한 사람의 행동을 반영한다. 바뀐 것이 있으면 true. */
export function act(game: Game, seat: number, online: boolean[], action: Action, now: number, seed: number): boolean {
  const players = online.length;
  if (action.t === 'settings') {
    const { mode, level, timed } = action.settings ?? {};
    if (game.phase !== 'lobby' || seat !== hostOf(online) || !Object.hasOwn(LEVELS, level) || !Object.hasOwn(MODES, mode)) return false;
    game.settings = { mode, level, timed: timed === true };
    return true;
  }
  if (action.t === 'start') {
    if (game.phase !== 'lobby' || seat !== hostOf(online) || players < minPlayers(game) || !online.every(Boolean)) return false;
    game.rounds = [];
    startRound(game, online, seed);
    return true;
  }
  if (action.t === 'again') {
    if (game.phase !== 'gallery') return false;
    game.first = (game.first + ROUNDS) % players;
    game.phase = 'lobby';
    game.rounds = [];
    return true;
  }

  const round = current(game);
  if (!round) return false;
  if (action.t === 'open') {
    if (game.phase !== 'draw' || (!game.solo && seat !== round.describer) || round.opened) return false;
    round.opened = true;
    return true;
  }
  // 늦게 도착한 지난 라운드의 메시지는 버린다.
  if (action.round !== game.rounds.length - 1) return false;
  if (action.t === 'star') {
    const { stars } = action;
    if (game.phase !== 'result' || game.settings.mode !== 'sketch' || !round.entrants.includes(action.seat)) return false;
    if (!Number.isInteger(stars) || stars < 1 || stars > STARS.max || round.stars[action.seat] === stars) return false;
    round.stars[action.seat] = stars;
    // 별점이 바뀌면 이미 넘어가려던 사람도 다시 확인한다.
    game.ready = [];
    return true;
  }
  if (action.t === 'next') {
    if (game.phase !== 'result' || game.ready.includes(seat)) return false;
    if (game.settings.mode === 'sketch' && round.entrants.some((s) => !round.stars[s])) return false;
    game.ready.push(seat);
    advance(game, online, seed);
    return true;
  }
  if (action.t === 'skip') {
    if (!canSkip(game, online)) return false;
    reveal(game, online);
    return true;
  }

  if (action.t === 'cover') {
    if (!game.solo || game.phase !== 'draw' || !round.opened || round.covered) return false;
    round.covered = true;
    return true;
  }

  if (game.phase !== 'draw' || seat === round.describer || (game.solo && !round.covered)) return false;
  switch (action.t) {
    case 'draw': {
      const pieces = parsePieces(action.pieces, MAX_PIECES);
      if (!pieces || game.settings.mode !== 'pieces' || game.done.includes(seat)) return false;
      round.drawings[seat] = pieces;
      return true;
    }
    case 'ink': {
      const { from } = action;
      const strokes = parseStrokes(action.strokes);
      const before = round.inks[seat] ?? [];
      if (!strokes || game.settings.mode !== 'sketch' || game.done.includes(seat)) return false;
      if (!Number.isInteger(from) || from < 0 || from > before.length) return false;
      const after = [...before.slice(0, from), ...strokes];
      if (after.length > INK_LIMIT.strokes || countPoints(after) > INK_LIMIT.points) return false;
      round.inks[seat] = after;
      return true;
    }
    case 'done': {
      game.done = game.done.filter((s) => s !== seat);
      if (action.done === true) game.done.push(seat);
      if (drawersOf(round, players).every((s) => game.done.includes(s))) reveal(game, online);
      return true;
    }
    case 'tap': {
      if (!round.picture.words.includes(action.word)) return false;
      const last = round.hits.filter((h) => h.word === action.word).at(-1);
      if ((last && now - last.at < FORBIDDEN.mergeMs) || round.hits.length >= 200) return false;
      round.hits.push({ word: action.word, by: seat, at: now });
      return true;
    }
    case 'untap': {
      const i = round.hits.map((h) => h.by).lastIndexOf(seat);
      if (i < 0) return false;
      round.hits.splice(i, 1);
      return true;
    }
  }
  return false;
}

/** 시간을 흘리거나 멈춘다. 설명하는 사람과 아직 만드는 사람이 있어야 시간이 흐른다. */
export function tick(game: Game, online: boolean[], now: number, seed: number): void {
  // 기다리던 사람이 끊기면 남은 사람들끼리 넘어간다.
  advance(game, online, seed);
  const { clock } = game;
  if (game.phase !== 'draw' || !clock) return;
  if (clock.endsAt !== null && now >= clock.endsAt) {
    const late = now - clock.endsAt;
    // 바로 끝내지 않고 마무리할 시간을 준다.
    if (clock.stage === 'last' || late >= CLOCK.lastMs) return reveal(game, online);
    clock.stage = 'last';
    clock.endsAt += CLOCK.lastMs;
  }
  const round = current(game);
  const running = (game.solo ? round.covered : round.opened && online[round.describer]) && drawersOf(round, online.length).some((s) => online[s] && !game.done.includes(s));
  if (running && clock.endsAt === null) clock.endsAt = now + clock.left;
  if (!running && clock.endsAt !== null) {
    clock.left = Math.max(0, clock.endsAt - now);
    clock.endsAt = null;
  }
}
