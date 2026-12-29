import { describe, expect, it } from 'vitest';
import { act, current, newGame, type Game } from '../../src/game/engine';
import { makeRng } from '../../src/game/rng';
import { SKETCHES, pickSketch, svgOf } from '../../src/game/sketches';
import { inksFor, viewFor } from '../../src/game/view';
import { EPIC_SKETCHES } from '../../src/game/sketches-epic';
import { MASTER_SKETCHES } from '../../src/game/sketches-master';
import { CLOCK, ROUNDS } from '../../src/shared/config';
import { ERASER, INK_LIMIT, type Stroke } from '../../src/shared/ink';
import type { Action } from '../../src/shared/protocol';

const both = [true, true];
const presence = { code: '1234', characters: [0, 1], online: both, rejoinRequest: false };
const run = (game: Game, seat: number, action: Action, now = 0) => act(game, seat, both, action, now, 7 + game.rounds.length);
const line = (id: number, pen = 0): Stroke => ({ id, pen, width: 0, points: [10, 10, 777, 333] });
const start = () => {
  const game = newGame();
  run(game, 0, { t: 'settings', settings: { mode: 'sketch', level: 'easy', timed: false } });
  run(game, 0, { t: 'start' });
  return game;
};

describe('손그림 원본', () => {
  it('100장이고, 저마다 금지어가 3개이며, 두 글자 이름이 없다', () => {
    expect(SKETCHES).toHaveLength(100);
    expect(new Set(SKETCHES.map((s) => s.title)).size).toBe(100);
    for (const s of SKETCHES) {
      expect(new Set(s.forbidden).size, s.title).toBe(3);
      expect(s.title.length).toBeGreaterThan(5);
    }
  });

  it('100장을 다 볼 때까지 같은 그림이 나오지 않고, 낱말 9개는 다른 그림 두 장의 금지어와 섞인다', () => {
    const rng = makeRng(4);
    const recent: string[] = [];
    for (let i = 0; i < 300; i++) {
      const { key, words, forbidden } = pickSketch(rng, recent);
      expect(recent.slice(-97)).not.toContain(key);
      expect(new Set(words).size).toBe(9);
      expect(forbidden.every((w) => words.includes(w))).toBe(true);
      expect(SKETCHES.filter((s) => s.forbidden.every((w) => words.includes(w)))).toHaveLength(3);
      recent.push(key);
      if (i === 99) expect(new Set(recent).size).toBe(100);
    }
  });
});

describe('손그림 진행', () => {
  it('획을 이어 붙이고 되돌리며, 잘못된 값은 버린다', () => {
    const game = start();
    const ids = () => (current(game).inks[1] ?? []).map((s) => s.id);
    expect(run(game, 1, { t: 'ink', round: 0, from: 0, strokes: [line(1), line(2)] })).toBe(true);
    expect(run(game, 1, { t: 'ink', round: 0, from: 1, strokes: [line(3, ERASER)] })).toBe(true);
    expect(ids()).toEqual([1, 3]);
    expect(run(game, 1, { t: 'ink', round: 0, from: 1, strokes: [] })).toBe(true);
    expect(ids()).toEqual([1]);
    expect(run(game, 1, { t: 'ink', round: 0, from: 5, strokes: [line(4)] })).toBe(false);
    expect(run(game, 1, { t: 'ink', round: 0, from: 1, strokes: [{ ...line(4), points: [10, 5000] }] })).toBe(false);
    expect(run(game, 1, { t: 'ink', round: 0, from: 1, strokes: [{ ...line(4), pen: 9 }] })).toBe(false);
    expect(run(game, 0, { t: 'ink', round: 0, from: 0, strokes: [line(4)] })).toBe(false);
    const long = Array.from({ length: 11 }, (_, i) => ({ ...line(10 + i), points: Array(INK_LIMIT.perStroke * 2).fill(1) }));
    expect(run(game, 1, { t: 'ink', round: 0, from: 1, strokes: long })).toBe(false);
    expect(ids()).toEqual([1]);
  });

  it('공개 전에는 원본도 상대 그림도 새지 않는다', () => {
    const game = start();
    run(game, 1, { t: 'ink', round: 0, from: 0, strokes: [line(1)] });
    const { drawing, ...rest } = viewFor(game, 1, presence, 0);
    expect(Object.keys(drawing!).sort()).toEqual(['pieces', 'taps', 'words']);
    expect(JSON.stringify(rest)).not.toMatch(/svg|path/);
    expect(JSON.stringify(rest)).not.toContain(current(game).picture.title);
    expect(viewFor(game, 0, presence, 0).describing!.svg).toContain('<path');
    expect(inksFor(game, 0)).toEqual([]);
    expect(inksFor(game, 1)).toHaveLength(1);
    run(game, 1, { t: 'done', round: 0, done: true });
    expect(inksFor(game, 0)).toEqual([{ round: 0, seat: 1, strokes: [line(1)] }]);
  });

  it('자동 채점하지 않고, 별점을 골라야 넘어가며, 별 하나 20점에서 금지어를 뺀다', () => {
    const game = start();
    run(game, 1, { t: 'tap', round: 0, word: current(game).picture.forbidden[1] });
    run(game, 1, { t: 'done', round: 0, done: true });
    const entry = () => viewFor(game, 0, presence, 0).result!.entries[0];
    expect(entry()).toMatchObject({ scored: null, stars: null, final: null });
    expect(run(game, 0, { t: 'next', round: 0 })).toBe(false);
    for (const stars of [0, 6, 2.5]) expect(run(game, 0, { t: 'star', round: 0, seat: 1, stars })).toBe(false);
    expect(run(game, 0, { t: 'star', round: 0, seat: 0, stars: 3 })).toBe(false);
    run(game, 0, { t: 'star', round: 0, seat: 1, stars: 3 });
    run(game, 0, { t: 'next', round: 0 });
    // 별점을 고치면 준비를 다시 받는다.
    run(game, 1, { t: 'star', round: 0, seat: 1, stars: 4 });
    expect(game.ready).toEqual([]);
    expect(entry()).toMatchObject({ stars: 4, final: 75 });
    run(game, 0, { t: 'next', round: 0 });
    run(game, 1, { t: 'next', round: 0 });
    expect(game.rounds).toHaveLength(2);
    for (let round = 1; round < ROUNDS; round++) {
      const drawer = 1 - current(game).describer;
      run(game, drawer, { t: 'done', round, done: true });
      run(game, 0, { t: 'star', round, seat: drawer, stars: 1 });
      run(game, 0, { t: 'next', round });
      run(game, 1, { t: 'next', round });
    }
    expect(game.phase).toBe('gallery');
    expect(new Set(game.rounds.map((r) => r.picture.key)).size).toBe(ROUNDS);
    expect(inksFor(game, 0)).toHaveLength(ROUNDS);
  });
});

describe('갑자기 나오는 대작', () => {
  /** 별점을 주며 한 판을 끝까지 하고 대작이 나온 라운드를 돌려준다. */
  const play = (game: Game, seed: number) => {
    const at: number[] = [];
    act(game, 0, both, { t: 'start' }, 0, seed);
    for (let round = 0; round < ROUNDS; round++) {
      const { epic, describer, picture } = current(game);
      if (epic) at.push(round);
      expect(EPIC_SKETCHES.some((s) => s.title === picture.title)).toBe(epic === 'epic');
      expect(MASTER_SKETCHES.some((s) => s.title === picture.title)).toBe(epic === 'master');
      expect(svgOf(picture.key)).toBe(picture.svg);
      const drawer = 1 - describer;
      expect(viewFor(game, drawer, presence, 0).epic).toBe(epic);
      expect(JSON.stringify(viewFor(game, drawer, presence, 0))).not.toContain(picture.title);
      if (game.clock) expect(game.clock.left).toBe(epic ? CLOCK.epicMs : CLOCK.mainMs);
      act(game, drawer, both, { t: 'done', round, done: true }, 0, seed);
      act(game, 0, both, { t: 'star', round, seat: drawer, stars: 3 }, 0, seed);
      for (const seat of [0, 1]) act(game, seat, both, { t: 'next', round }, 0, seed * 31 + round);
    }
    expect(game.phase).toBe('gallery');
    act(game, 0, both, { t: 'again' }, 0, seed);
    return at;
  };

  it('손그림 한 판에 한 번, 첫 라운드가 아닌 때에 나오고 열다섯 판 동안 겹치지 않는다', () => {
    const game = newGame();
    run(game, 0, { t: 'settings', settings: { mode: 'sketch', level: 'easy', timed: true } });
    const at = Array.from({ length: 15 }, (_, i) => play(game, 1000 + i * 7919));
    expect(at.every((r) => r.length === 1 && r[0] > 0)).toBe(true);
    expect(new Set(at.flat()).size).toBeGreaterThan(2);
    expect(game.recent.filter((k) => [...EPIC_SKETCHES, ...MASTER_SKETCHES].some((s) => s.title === k))).toHaveLength(15);
  });

  it('12장이고, 선이 많으며, 저마다 금지어가 3개다', () => {
    expect(new Set(EPIC_SKETCHES.map((s) => s.title)).size).toBe(12);
    for (const s of EPIC_SKETCHES) {
      expect(SKETCHES.some((other) => other.title === s.title)).toBe(false);
      expect(new Set(s.forbidden).size, s.title).toBe(3);
      const { svg } = pickSketch(makeRng(1), [], [s]);
      expect(svg!.match(/[Mm]/g)!.length, s.title).toBeGreaterThan(90);
      expect(svg).not.toMatch(/NaN|undefined/);
    }
  });

  it('명작은 다른 작품의 낱말과 섞여서 금지어만 보고는 알 수 없다', () => {
    for (const s of MASTER_SKETCHES)
      for (let seed = 0; seed < 20; seed++) {
        const { words, svg } = pickSketch(makeRng(seed), [], [s]);
        expect(new Set(words).size).toBe(9);
        expect(words).toEqual(expect.arrayContaining(s.forbidden));
        expect(svg!.length).toBeGreaterThan(50_000);
        expect(svg).not.toMatch(/NaN|<image|href|script/);
      }
  });
});
