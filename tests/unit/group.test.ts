import { describe, expect, it } from 'vitest';
import { act, canSkip, current, newGame, tick, type Game } from '../../src/game/engine';
import { inksFor, viewFor } from '../../src/game/view';
import { ROUNDS } from '../../src/shared/config';
import type { Action, Settings } from '../../src/shared/protocol';

const all = (n: number) => Array(n).fill(true) as boolean[];
const run = (game: Game, seat: number, online: boolean[], action: Action, now = 0) => act(game, seat, online, action, now, 31 + game.rounds.length);
const see = (game: Game, seat: number, online: boolean[]) => viewFor(game, seat, { code: '1234', characters: online.map((_, i) => i), online, rejoinRequest: false }, 0);
const start = (n: number, settings: Partial<Settings> = {}) => {
  const game = newGame();
  run(game, 0, all(n), { t: 'settings', settings: { mode: 'pieces', level: 'easy', timed: false, ...settings } });
  run(game, 0, all(n), { t: 'start' });
  return game;
};

describe('여러 명', () => {
  it.each([3, 4, 5, 6])('%i명이 6라운드를 하면 설명 횟수가 최대 한 번 차이나고, 다음 판은 이어지는 사람부터 설명한다', (n) => {
    const game = start(n);
    const count = Array(n).fill(0) as number[];
    for (let match = 0; match < 2; match++) {
      for (let round = 0; round < ROUNDS; round++) {
        const { describer, picture } = current(game);
        expect(describer).toBe((match * ROUNDS + round) % n);
        count[describer]++;
        const drawers = [...Array(n).keys()].filter((s) => s !== describer);
        run(game, drawers[0], all(n), { t: 'draw', round, pieces: picture.pieces });
        for (const s of drawers) {
          expect(game.phase).toBe('draw');
          run(game, s, all(n), { t: 'done', round, done: true });
        }
        const { entries } = see(game, 0, all(n)).result!;
        expect(entries.map((e) => e.seat)).toEqual(drawers);
        expect(entries.map((e) => e.final)).toEqual(drawers.map((_, i) => (i ? 0 : 100)));
        for (let s = 0; s < n; s++) run(game, s, all(n), { t: 'next', round });
      }
      expect(game.phase).toBe('gallery');
      run(game, 1, all(n), { t: 'again' });
      run(game, 0, all(n), { t: 'start' });
    }
    expect(Math.max(...count) - Math.min(...count)).toBeLessThanOrEqual(1);
  });

  it('공개 전에는 만드는 사람끼리도 서로의 그림을 볼 수 없다', () => {
    const game = start(4);
    run(game, 1, all(4), { t: 'draw', round: 0, pieces: [{ shape: 'drop', color: 1, x: 123, y: 457, rot: 15, size: 1 }] });
    run(game, 1, all(4), { t: 'done', round: 0, done: true });
    for (const s of [0, 2, 3]) expect(JSON.stringify(see(game, s, all(4)))).not.toContain('"x":123');
    const sketch = start(4, { mode: 'sketch' });
    run(sketch, 1, all(4), { t: 'ink', round: 0, from: 0, strokes: [{ id: 5, pen: 0, width: 0, points: [1, 1] }] });
    expect(inksFor(sketch, 2)).toEqual([{ round: 0, seat: 2, strokes: [] }]);
  });

  it('여러 명이 같은 금지어를 동시에 눌러도 1회로 친다', () => {
    const game = start(5);
    const word = current(game).picture.forbidden[0];
    for (const s of [1, 2, 3, 4]) run(game, s, all(5), { t: 'tap', round: 0, word }, s * 300);
    expect(current(game).hits).toHaveLength(1);
  });

  it('만드는 사람이 끊기면 나머지가 다 끝낸 뒤 빼고 공개할 수 있다', () => {
    const game = start(4);
    const online = [true, true, true, false];
    expect(canSkip(game, online)).toBe(false);
    run(game, 1, online, { t: 'done', round: 0, done: true });
    expect(run(game, 1, online, { t: 'skip', round: 0 })).toBe(false);
    run(game, 2, online, { t: 'done', round: 0, done: true });
    expect(game.phase).toBe('draw');
    expect(run(game, 0, online, { t: 'skip', round: 0 })).toBe(true);
    expect(current(game).entrants).toEqual([1, 2]);
  });

  it('설명하는 사람이 끊기면 바로 공개할 수 있고, 다음 설명 차례도 접속한 사람에게 간다', () => {
    const game = start(4);
    const online = [false, false, true, true];
    expect(run(game, 2, online, { t: 'skip', round: 0 })).toBe(true);
    run(game, 2, online, { t: 'next', round: 0 });
    run(game, 3, online, { t: 'next', round: 0 });
    expect(game.rounds).toHaveLength(2);
    expect(current(game).describer).toBe(2);
  });

  it('결과 화면에서 기다리던 사람이 끊기면 남은 사람끼리 넘어간다', () => {
    const game = start(3);
    for (const s of [1, 2]) run(game, s, all(3), { t: 'done', round: 0, done: true });
    run(game, 0, all(3), { t: 'next', round: 0 });
    run(game, 1, all(3), { t: 'next', round: 0 });
    expect(game.phase).toBe('result');
    tick(game, [true, true, false], 0, 9);
    expect(game.rounds).toHaveLength(2);
  });

  it('두 명일 때는 건너뛰지 않고 상대를 기다린다', () => {
    const game = start(2);
    expect(canSkip(game, [true, false])).toBe(false);
    run(game, 1, all(2), { t: 'done', round: 0, done: true });
    run(game, 0, [true, false], { t: 'next', round: 0 });
    tick(game, [true, false], 0, 9);
    expect(game.phase).toBe('result');
    expect(game.rounds).toHaveLength(1);
  });

  it('손그림은 모든 그림에 별점을 줘야 넘어간다', () => {
    const game = start(3, { mode: 'sketch' });
    for (const s of [1, 2]) run(game, s, all(3), { t: 'done', round: 0, done: true });
    run(game, 0, all(3), { t: 'star', round: 0, seat: 1, stars: 5 });
    expect(run(game, 0, all(3), { t: 'next', round: 0 })).toBe(false);
    run(game, 0, all(3), { t: 'star', round: 0, seat: 2, stars: 2 });
    for (const s of [0, 1, 2]) run(game, s, all(3), { t: 'next', round: 0 });
    expect(game.rounds).toHaveLength(2);
  });

  it('방장이 끊기면 다음 사람이 방장이 된다', () => {
    const game = newGame();
    expect(see(game, 1, [false, true, true]).host).toBe(1);
    expect(run(game, 1, [false, true, true], { t: 'settings', settings: { mode: 'sketch', level: 'easy', timed: false } })).toBe(true);
  });
});
