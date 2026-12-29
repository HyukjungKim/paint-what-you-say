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
