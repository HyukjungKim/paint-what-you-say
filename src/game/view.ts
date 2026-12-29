import { FORBIDDEN, STARS } from '../shared/config';
import type { GameView, ResultView } from '../shared/protocol';
import type { Stroke } from '../shared/ink';
import { canSkip, current, hostOf, type Game, type Round } from './engine';

function resultOf(round: Round): ResultView {
  const said = round.picture.forbidden
    .map((word) => ({ word, count: round.hits.filter((h) => h.word === word).length }))
    .filter(({ count }) => count > 0);
  const penalty = said.reduce((sum, s) => sum + s.count, 0) * FORBIDDEN.penalty;
  return {
    key: round.picture.key,
    title: round.picture.title,
    describer: round.describer,
    source: round.picture.pieces,
    svg: round.picture.svg,
    forbidden: round.picture.forbidden,
    said,
    penalty,
    entries: round.entrants.map((seat) => {
      const scored = round.scored[seat] ?? null;
      const stars = round.stars[seat] ?? null;
      const base = scored?.score ?? (stars && stars * STARS.worth);
      return { seat, pieces: round.drawings[seat] ?? [], scored, stars, final: base === null ? null : Math.max(0, base - penalty) };
    }),
  };
}

export interface Presence {
  code: string;
  characters: number[];
  online: boolean[];
  rejoinRequest: boolean;
}

/** 그 자리에서 봐도 되는 것만 골라 담는다. 원본은 결과가 나오기 전까지 설명하는 사람에게만 간다. */
export function viewFor(game: Game, seat: number, presence: Presence, now: number): GameView {
  const round = game.rounds.length ? current(game) : null;
  const view: GameView = {
    code: presence.code,
    seat,
    host: hostOf(presence.online),
    solo: !!game.solo,
    phase: game.phase,
    settings: game.settings,
    players: presence.characters.map((character, i) => ({
      character,
      online: presence.online[i],
      done: game.done.includes(i),
      ready: game.ready.includes(i),
    })),
    round: Math.max(0, game.rounds.length - 1),
    describer: round?.describer ?? game.first % Math.max(1, presence.characters.length),
    opened: round?.opened ?? false,
    epic: round?.epic ?? false,
    rejoinRequest: presence.rejoinRequest,
    canSkip: canSkip(game, presence.online),
  };
  if (!round) return view;
  if (game.phase === 'draw') {
    if (game.clock) {
      const { stage, left, endsAt } = game.clock;
      view.clock = { stage, remainingMs: endsAt === null ? left : Math.max(0, endsAt - now), running: endsAt !== null };
    }
    if (game.solo || seat === round.describer) {
      const { title, pieces, svg, forbidden } = round.picture;
      view.describing = { title, pieces, svg, forbidden };
    }
    if (game.solo ? round.covered : seat !== round.describer) {
      view.drawing = { words: round.picture.words, pieces: round.drawings[seat] ?? [], taps: round.hits.filter((h) => h.by === seat).length };
    }
  }
  if (game.phase === 'result') view.result = resultOf(round);
  if (game.phase === 'gallery') view.gallery = game.rounds.map(resultOf);
  return view;
}

/** 그 자리에서 봐도 되는 손그림. 결과가 나오기 전에는 자기 것만 보인다. */
export function inksFor(game: Game, seat: number): { round: number; seat: number; strokes: Stroke[] }[] {
  if (game.settings.mode !== 'sketch' || !game.rounds.length) return [];
  const last = game.rounds.length - 1;
  if (game.phase === 'draw') return seat === current(game).describer ? [] : [{ round: last, seat, strokes: current(game).inks[seat] ?? [] }];
  const open = game.phase === 'result' ? [last] : game.phase === 'gallery' ? game.rounds.map((_, i) => i) : [];
  return open.flatMap((round) => Object.entries(game.rounds[round].inks).map(([s, strokes]) => ({ round, seat: Number(s), strokes })));
}
