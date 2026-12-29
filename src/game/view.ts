import { FORBIDDEN } from '../shared/config';
import type { GameView, ResultView } from '../shared/protocol';
import { current, type Game, type Round } from './engine';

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
    forbidden: round.picture.forbidden,
    said,
    penalty,
    entries: Object.entries(round.scored).map(([seat, scored]) => ({
      seat: Number(seat),
      pieces: round.drawings[Number(seat)],
      scored,
      final: Math.max(0, scored.score - penalty),
    })),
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
    rejoinRequest: presence.rejoinRequest,
  };
  if (!round) return view;
  if (game.phase === 'draw') {
    if (game.clock) {
      const { stage, left, endsAt } = game.clock;
      view.clock = { stage, remainingMs: endsAt === null ? left : Math.max(0, endsAt - now), running: endsAt !== null };
    }
    if (seat === round.describer) {
      const { title, pieces, forbidden } = round.picture;
      view.describing = { title, pieces, forbidden };
    } else {
      view.drawing = { words: round.picture.words, pieces: round.drawings[seat] ?? [], taps: round.hits.filter((h) => h.by === seat).length };
    }
  }
  if (game.phase === 'result') view.result = resultOf(round);
  if (game.phase === 'gallery') view.gallery = game.rounds.map(resultOf);
  return view;
}
