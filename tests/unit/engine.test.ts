import { describe, expect, it } from 'vitest';
import { act, current, newGame, tick, type Game } from '../../src/game/engine';
import { viewFor } from '../../src/game/view';
import { CLOCK, ROUNDS } from '../../src/shared/config';
import type { Action } from '../../src/shared/protocol';

const both = [true, true];
const presence = { code: '1234', characters: [0, 1], online: both, rejoinRequest: false };
let seed = 1;
const run = (game: Game, seat: number, action: Action, now = 0) => act(game, seat, both, action, now, seed++);
const start = (timed = false) => {
  const game = newGame();
  run(game, 0, { t: 'settings', settings: { mode: 'pieces', level: 'normal', timed } });
  expect(run(game, 0, { t: 'start' })).toBe(true);
  return game;
};

describe('진행', () => {
  it('6라운드 동안 설명하는 사람이 번갈아 바뀌고 전시회로 끝난다', () => {
    const game = start();
    const describers: number[] = [];
    const keys: string[] = [];
    for (let round = 0; round < ROUNDS; round++) {
      const { describer, picture } = current(game);
      const drawer = 1 - describer;
      describers.push(describer);
      keys.push(picture.key);
      run(game, describer, { t: 'open' });
      run(game, drawer, { t: 'draw', round, pieces: picture.pieces });
      run(game, drawer, { t: 'done', round, done: true });
      expect(viewFor(game, 0, presence, 0).result!.entries[0].final).toBe(100);
      run(game, 0, { t: 'next', round });
      expect(game.phase).toBe('result');
      run(game, 1, { t: 'next', round });
    }
    expect(describers).toEqual([0, 1, 0, 1, 0, 1]);
    expect(new Set(keys).size).toBe(ROUNDS);
    expect(game.phase).toBe('gallery');
    expect(viewFor(game, 1, presence, 0).gallery).toHaveLength(ROUNDS);
  });

  it('방장만 설정을 바꾸고 시작한다', () => {
    const game = newGame();
    expect(run(game, 1, { t: 'start' })).toBe(false);
    expect(run(game, 1, { t: 'settings', settings: { mode: 'pieces', level: 'hard', timed: true } })).toBe(false);
    expect(act(game, 0, [true, false], { t: 'start' }, 0, 1)).toBe(false);
  });

  it('지난 라운드의 늦은 메시지와 잘못된 값은 버린다', () => {
    const game = start();
    expect(run(game, 1, { t: 'draw', round: 3, pieces: [] })).toBe(false);
    expect(run(game, 1, { t: 'draw', round: 0, pieces: [{ shape: 'circle', color: 99, x: 0, y: 0, rot: 0, size: 0 }] })).toBe(false);
    expect(run(game, 0, { t: 'draw', round: 0, pieces: [] })).toBe(false);
  });
});

describe('비밀 유지', () => {
  it('결과가 나오기 전에는 원본이 만드는 사람에게, 그림이 설명하는 사람에게 가지 않는다', () => {
    const game = start();
    const { picture } = current(game);
    run(game, 1, { t: 'draw', round: 0, pieces: [{ shape: 'drop', color: 1, x: 123, y: 457, rot: 15, size: 1 }] });
    // 낱말 9개에는 진짜가 섞여 있지만 어느 것이 진짜인지는 알 수 없다.
    const { drawing, ...rest } = viewFor(game, 1, presence, 0);
    const drawer = JSON.stringify({ ...rest, pieces: drawing!.pieces, keys: Object.keys(drawing!) });
    expect(drawing!.words).toHaveLength(9);
    const describer = JSON.stringify(viewFor(game, 0, presence, 0));
    expect(drawer).not.toContain(picture.title);
    expect(drawer).not.toContain(picture.key);
    expect(drawer).not.toContain('"forbidden"');
    for (const p of picture.pieces) expect(drawer).not.toContain(JSON.stringify(p));
    expect(describer).toContain(picture.title);
    expect(describer).not.toContain('"x":123');
    expect(describer).not.toContain('"words"');
  });
});

describe('금지어', () => {
  it('진짜만 1회당 5점 감점하고, 잠깐 사이 여러 번 누르면 1회로 치고, 취소할 수 있다', () => {
    const game = start();
    const { picture } = current(game);
    const fake = picture.words.find((w) => !picture.forbidden.includes(w))!;
    const tap = (word: string, now: number) => run(game, 1, { t: 'tap', round: 0, word }, now);
    tap(picture.forbidden[0], 0);
    tap(picture.forbidden[0], 1000);
    tap(picture.forbidden[0], 9000);
    tap(fake, 10_000);
    tap(picture.forbidden[1], 20_000);
    run(game, 1, { t: 'untap', round: 0 });
    run(game, 1, { t: 'draw', round: 0, pieces: picture.pieces });
    run(game, 1, { t: 'done', round: 0, done: true });
    const result = viewFor(game, 1, presence, 0).result!;
    expect(result.said).toEqual([{ word: picture.forbidden[0], count: 2 }]);
    expect(result.penalty).toBe(10);
    expect(result.entries[0].final).toBe(90);
  });
});

describe('3분 모드', () => {
  it('그림을 펼쳐야 시간이 흐르고, 끝나면 마무리 20초 뒤에 공개한다', () => {
    const game = start(true);
    tick(game, both, 0, 5);
    expect(game.clock!.endsAt).toBeNull();
    run(game, 0, { t: 'open' });
    tick(game, both, 1000, 5);
    tick(game, both, 1000 + CLOCK.mainMs, 5);
    expect(game.phase).toBe('draw');
    expect(viewFor(game, 1, presence, 1000 + CLOCK.mainMs).clock).toEqual({ stage: 'last', remainingMs: CLOCK.lastMs, running: true });
    tick(game, both, 999 + CLOCK.mainMs + CLOCK.lastMs, 5);
    expect(game.phase).toBe('draw');
    tick(game, both, 1000 + CLOCK.mainMs + CLOCK.lastMs, 5);
    expect(game.phase).toBe('result');
    expect(viewFor(game, 1, presence, 0).result!.entries[0].final).toBe(0);
  });

  it('한 사람이 끊기면 멈췄다가 돌아오면 이어진다', () => {
    const game = start(true);
    run(game, 0, { t: 'open' });
    tick(game, both, 0, 5);
    tick(game, [true, false], 60_000, 5);
    tick(game, [true, false], 900_000, 5);
    expect(viewFor(game, 0, presence, 900_000).clock).toEqual({ stage: 'main', remainingMs: 120_000, running: false });
    tick(game, both, 900_000, 5);
    expect(game.clock!.endsAt).toBe(1_020_000);
  });
});
