import { CLOCK, FORBIDDEN, LEVELS, MAX_PIECES, MIN_PLAYERS, MODES, ROUNDS, STARS } from '../shared/config';
import { INK_LIMIT, countPoints, parseStrokes, type Stroke } from '../shared/ink';
import type { Action, Phase, Scored, Settings } from '../shared/protocol';
import { parsePieces, type Piece } from '../shared/shapes';
import { generatePicture, type Picture } from './generate';
import { makeRng } from './rng';
import { scoreDrawing } from './score';
import { pickSketch } from './sketches';

export interface Hit {
  word: string;
  /** 처음 누른 자리 */
  by: number;
  at: number;
}

export interface Round {
  picture: Picture;
  describer: number;
  opened: boolean;
  /** 자리 번호별 그림 */
  drawings: Record<number, Piece[]>;
  /** 자리 번호별 손그림 */
  inks: Record<number, Stroke[]>;
  /** 자리 번호별 별점 */
  stars: Record<number, number>;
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
  phase: Phase;
  settings: Settings;
  /** 첫 라운드를 설명하는 자리 */
  first: number;
  rounds: Round[];
  clock: Clock | null;
  done: number[];
  ready: number[];
  /** 최근에 나온 그림. 오래된 것부터 */
  recent: string[];
}

export const newGame = (): Game => ({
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
  game.recent = [...game.recent.filter((k) => !keys.includes(k)), ...keys].slice(-80);
}

function startRound(game: Game, players: number, seed: number): void {
  const { mode, level } = game.settings;
  const picture = mode === 'sketch' ? pickSketch(makeRng(seed), game.recent) : generatePicture(makeRng(seed), level, game.recent);
  remember(game, [picture.key]);
  const describer = (game.first + game.rounds.length) % players;
  game.rounds.push({ picture, describer, opened: false, drawings: {}, inks: {}, stars: {}, hits: [], scored: {} });
  game.phase = 'draw';
  game.done = [];
  game.ready = [];
  game.clock = game.settings.timed ? { stage: 'main', left: CLOCK.mainMs, endsAt: null } : null;
}

function reveal(game: Game, players: number): void {
  const round = current(game);
  for (const seat of drawersOf(round, players)) {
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

/** 한 사람의 행동을 반영한다. 바뀐 것이 있으면 true. */
export function act(game: Game, seat: number, online: boolean[], action: Action, now: number, seed: number): boolean {
  const players = online.length;
  if (action.t === 'settings') {
    const { mode, level, timed } = action.settings ?? {};
    if (game.phase !== 'lobby' || seat !== 0 || !Object.hasOwn(LEVELS, level) || !Object.hasOwn(MODES, mode)) return false;
    game.settings = { mode, level, timed: timed === true };
    return true;
  }
  if (action.t === 'start') {
    if (game.phase !== 'lobby' || seat !== 0 || players < MIN_PLAYERS || !online.every(Boolean)) return false;
    game.rounds = [];
    startRound(game, players, seed);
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
    if (game.phase !== 'draw' || seat !== round.describer || round.opened) return false;
    round.opened = true;
    return true;
  }
  // 늦게 도착한 지난 라운드의 메시지는 버린다.
  if (action.round !== game.rounds.length - 1) return false;
  if (action.t === 'star') {
    const { stars } = action;
    if (game.phase !== 'result' || game.settings.mode !== 'sketch' || !drawersOf(round, players).includes(action.seat)) return false;
    if (!Number.isInteger(stars) || stars < 1 || stars > STARS.max || round.stars[action.seat] === stars) return false;
    round.stars[action.seat] = stars;
    // 별점이 바뀌면 이미 넘어가려던 사람도 다시 확인한다.
    game.ready = [];
    return true;
  }
  if (action.t === 'next') {
    if (game.phase !== 'result' || game.ready.includes(seat)) return false;
    if (game.settings.mode === 'sketch' && drawersOf(round, players).some((s) => !round.stars[s])) return false;
    game.ready.push(seat);
    if (game.ready.length < players) return true;
    if (game.rounds.length < ROUNDS) startRound(game, players, seed);
    else game.phase = 'gallery';
    return true;
  }

  if (game.phase !== 'draw' || seat === round.describer) return false;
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
      if (drawersOf(round, players).every((s) => game.done.includes(s))) reveal(game, players);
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
export function tick(game: Game, online: boolean[], now: number): void {
  const { clock } = game;
  if (game.phase !== 'draw' || !clock) return;
  if (clock.endsAt !== null && now >= clock.endsAt) {
    const late = now - clock.endsAt;
    // 바로 끝내지 않고 마무리할 시간을 준다.
    if (clock.stage === 'last' || late >= CLOCK.lastMs) return reveal(game, online.length);
    clock.stage = 'last';
    clock.endsAt += CLOCK.lastMs;
  }
  const round = current(game);
  const running = round.opened && online[round.describer] && drawersOf(round, online.length).some((s) => online[s] && !game.done.includes(s));
  if (running && clock.endsAt === null) clock.endsAt = now + clock.left;
  if (!running && clock.endsAt !== null) {
    clock.left = Math.max(0, clock.endsAt - now);
    clock.endsAt = null;
  }
}
