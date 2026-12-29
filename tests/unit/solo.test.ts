import { expect, it } from 'vitest';
import { act, current, newGame, tick } from '../../src/game/engine';
import { viewFor } from '../../src/game/view';
import type { Mode } from '../../src/shared/config';
import type { Action } from '../../src/shared/protocol';

const see = (game: ReturnType<typeof newGame>) => viewFor(game, 0, { code: '1234', characters: [0], online: [true], rejoinRequest: false }, 0);

it.each<Mode>(['pieces', 'sketch'])('혼자 %s 6라운드를 전시회까지 할 수 있다', (mode) => {
  const game = newGame(true);
  const go = (action: Action) => act(game, 0, [true], action, 0, 11 + game.rounds.length);
  go({ t: 'settings', settings: { mode, level: 'easy', timed: false } });
  expect(go({ t: 'start' })).toBe(true);
  for (let round = 0; round < 6; round++) {
    // 원본을 덮기 전에는 만들 수 없다.
    expect(see(game).drawing).toBeUndefined();
    expect(go({ t: 'done', round, done: true })).toBe(false);
    expect(go({ t: 'cover', round })).toBe(false);
    go({ t: 'open' });
    expect(go({ t: 'cover', round })).toBe(true);
    expect(see(game).drawing).toBeDefined();
    if (mode === 'pieces') go({ t: 'draw', round, pieces: current(game).picture.pieces });
    go({ t: 'done', round, done: true });
    if (mode === 'sketch') go({ t: 'star', round, seat: 0, stars: 5 });
    expect(see(game).result!.entries[0].final).toBe(100);
    go({ t: 'next', round });
  }
  expect(game.phase).toBe('gallery');
  go({ t: 'again' });
  expect(go({ t: 'start' })).toBe(true);
});

it('혼자 할 때 3분은 원본을 덮은 뒤부터 흐른다', () => {
  const game = newGame(true);
  const go = (action: Action) => act(game, 0, [true], action, 0, 5);
  go({ t: 'settings', settings: { mode: 'pieces', level: 'easy', timed: true } });
  go({ t: 'start' });
  go({ t: 'open' });
  tick(game, [true], 0, 5);
  expect(game.clock!.endsAt).toBeNull();
  go({ t: 'cover', round: 0 });
  tick(game, [true], 1000, 5);
  expect(game.clock!.endsAt).toBe(181_000);
});

it('둘이 할 때는 덮기로 원본과 만들기를 함께 볼 수 없다', () => {
  const game = newGame();
  act(game, 0, [true, true], { t: 'start' }, 0, 5);
  act(game, 0, [true, true], { t: 'open' }, 0, 5);
  expect(act(game, 0, [true, true], { t: 'cover', round: 0 }, 0, 5)).toBe(false);
  expect(act(game, 1, [true, true], { t: 'cover', round: 0 }, 0, 5)).toBe(false);
});
