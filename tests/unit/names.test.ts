import { expect, it } from 'vitest';
import { generatePicture } from '../../src/game/generate';
import { MOODS, RECIPES } from '../../src/game/recipes';
import { makeRng } from '../../src/game/rng';
import { CHARACTERS } from '../../src/shared/characters';

it('매번 다른 그림이 나온다', () => {
  const rng = makeRng(1);
  const seen = new Set(Array.from({ length: 500 }, () => JSON.stringify(generatePicture(rng, 'easy').pieces)));
  expect(seen.size).toBeGreaterThan(495);
});

it('두 글자 이름을 쓰지 않는다', () => {
  for (const { name } of CHARACTERS) expect(name.length).toBeGreaterThan(2);
  for (const mood of MOODS) for (const r of Object.values(RECIPES).flat()) expect(`${mood} ${r.subject}`.length).toBeGreaterThan(5);
  for (const r of Object.values(RECIPES).flat()) expect(r.subject.length, r.subject).toBeGreaterThan(2);
});

it('조각 배치는 난이도마다 50종류이고, 이름과 대표 낱말이 겹치지 않는다', () => {
  for (const list of Object.values(RECIPES)) expect(list).toHaveLength(50);
  const all = Object.values(RECIPES).flat();
  expect(new Set(all.map((r) => r.subject)).size).toBe(150);
  expect(new Set(all.map((r) => r.noun)).size).toBe(150);
  // 서버는 40자 미만인 이름만 기억한다.
  for (const r of all) expect(r.subject.length).toBeLessThan(40);
});

it.each(['easy', 'normal', 'hard'] as const)('%s 50종류를 다 볼 때까지 같은 종류가 나오지 않는다', (level) => {
  const rng = makeRng(9);
  const recent: string[] = [];
  for (let i = 0; i < 50; i++) recent.push(generatePicture(rng, level, recent).key);
  expect(new Set(recent).size).toBe(50);
});

it('제목에 꾸미는 말이 두 번 겹치지 않는다', () => {
  const rng = makeRng(3);
  for (const level of ['easy', 'normal', 'hard'] as const) {
    const recent: string[] = [];
    for (let i = 0; i < 50; i++) {
      const { key, title } = generatePicture(rng, level, recent);
      recent.push(key);
      const mood = MOODS.find((m) => title.startsWith(`${m} `));
      if (mood) expect(title.slice(mood.length + 1), title).not.toContain(' ');
      else expect(title).toBe(key);
      expect(title.length).toBeGreaterThan(4);
    }
  }
});
