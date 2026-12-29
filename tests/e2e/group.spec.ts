import { expect, test, type Browser } from '@playwright/test';
import { newPlayer, place, reveal, stroke, watch, type Player } from './helpers';

const SHOTS = process.env.SHOTS;
const shot = async (player: Player, name: string, fullPage = false) => SHOTS && (await player.page.screenshot({ path: `${SHOTS}/${name}.png`, fullPage }));

async function gather(browser: Browser, n: number, mode: string): Promise<{ players: Player[]; code: string }> {
  const players = await Promise.all(Array.from({ length: n }, () => newPlayer(browser)));
  await players[0].page.goto('/');
  await players[0].page.getByRole('button', { name: '방 만들기' }).click();
  const code = (await players[0].page.locator('[data-code]').textContent())!;
  for (const p of players.slice(1)) {
    await p.page.goto(`/?room=${code}`);
    await expect(p.page.locator('[data-code]')).toHaveText(code);
  }
  await expect(players[0].page.locator('[data-people] li:not(.empty)')).toHaveCount(n);
  await players[0].page.locator(`label:has([value=${mode}])`).click();
  await expect(players[n - 1].page.locator(`[value=${mode}]`)).toBeChecked();
  return { players, code };
}

test('네 명이 조각 배치를 6라운드까지 한다. 끊긴 사람은 빼고 진행하고, 돌아오면 다시 낀다', async ({ browser }) => {
  const { players } = await gather(browser, 4, 'pieces');
  await players[0].page.getByRole('button', { name: '4명이서 시작하기' }).click();
  for (let round = 0; round < 6; round++) {
    await expect.poll(() => players[0].view().round).toBe(round);
    const who = players[0].view().describer;
    expect(who).toBe(round % 4);
    const describer = players[who];
    await describer.page.getByRole('button', { name: '그림 펼치기' }).click();
    await expect(describer.page.locator('.title')).toBeVisible();
    const { pieces, title } = describer.view().describing!;
    const drawers = players.filter((p) => p !== describer);
    for (const d of drawers) await expect(d.page.locator('.editor')).toBeVisible();

    // 한 명은 똑같이, 한 명은 하나 빼고, 한 명은 비워 둔다.
    const build = async (d: Player, list: typeof pieces) => {
      for (const p of list) await place(d.page, p);
    };
    await Promise.all([build(drawers[0], pieces), build(drawers[1], pieces.slice(1))]);
    await reveal(drawers[0].page);
    await expect(drawers[0].page.locator('[data-status]')).toContainText('기다리는 중');
    if (round === 0) {
      await shot(drawers[0], 'g1-waiting');
      // 다 했다고 한 뒤에도 고칠 수 있다.
      await drawers[0].page.getByRole('button', { name: '다시 고치기' }).click();
      await drawers[0].page.locator('[data-tool=trash]').click();
      await place(drawers[0].page, pieces[pieces.length - 1]);
      await reveal(drawers[0].page);
    }
    await reveal(drawers[1].page);
    const scores = round === 1 ? 2 : 3;
    if (round === 1) {
      // 마지막 사람이 창을 닫으면 빼고 공개한다.
      const lost = drawers[2];
      const context = lost.page.context();
      await lost.page.close();
      await describer.page.getByRole('button', { name: '빼고 공개하기' }).click();
      await describer.page.locator('[data-skip-yes]').click();
      await expect(describer.page.locator('.strip li')).toHaveCount(2);
      const back = watch(await context.newPage());
      await back.page.goto('/');
      await back.page.getByRole('button', { name: '이어하기' }).click();
      await expect(back.page.locator('.title')).toHaveText(title);
      Object.assign(lost, back);
    } else await reveal(drawers[2].page);

    for (const { page } of players) {
      await expect(page.locator('.title')).toHaveText(title);
      await expect(page.locator('.strip li')).toHaveCount(scores);
    }
    {
      // 설명한 사람은 가장 닮은 그림부터 본다.
      await expect(describer.page.locator('.score strong')).toHaveText('100');
      await describer.page.locator('.strip button').nth(1).click();
      expect(Number(await describer.page.locator('.score strong').textContent())).toBeLessThan(100);
      if (round === 2) await shot(describer, 'g2-result', true);
    }
    for (const { page } of players) await page.locator('[data-next]').click();
  }
  for (const { page } of players) await expect(page.locator('.wall li')).toHaveCount(6);
  await players[2].page.locator('[data-round="2"]').click();
  await expect(players[2].page.locator('#sheet figure')).toHaveCount(4);
  await shot(players[2], 'g3-compare');
});

test('여섯 명이 손그림을 하고, 일곱째는 들어가지 못한다', async ({ browser }) => {
  const { players, code } = await gather(browser, 6, 'sketch');
  await shot(players[0], 'g4-lobby', true);
  const extra = await newPlayer(browser);
  await extra.page.goto(`/?room=${code}`);
  await expect(extra.page.locator('.message')).toContainText('다 찬 방');
  await players[0].page.getByRole('button', { name: '6명이서 시작하기' }).click();
  const [describer, ...drawers] = players;
  await describer.page.getByRole('button', { name: '그림 펼치기' }).click();
  await Promise.all(drawers.map((d, i) => stroke(d.page, [[200, 200 + i * 100], [600, 300 + i * 100]])));
  await drawers[0].page.waitForTimeout(400);
  // 설명하는 사람의 화면에는 만드는 사람의 그림이 하나도 오지 않는다.
  expect(describer.log.filter((m) => m.startsWith('{"t":"ink"'))).toEqual([]);
  for (const [i, d] of drawers.entries()) {
    const mine = d.log.filter((m) => m.startsWith('{"t":"ink"')).map((m) => JSON.parse(m).seat);
    expect(new Set(mine)).toEqual(new Set([i + 1]));
  }
  for (const d of drawers) await reveal(d.page);
  await expect(describer.page.locator('.strip li')).toHaveCount(5);
  for (let i = 0; i < 5; i++) {
    await describer.page.locator('.strip button').nth(i).click();
    await describer.page.locator(`[data-star="${(i % 5) + 1}"]`).click();
    await expect(players[3].page.locator('.strip small').nth(i)).toContainText(`별 ${(i % 5) + 1}개`);
  }
  await shot(describer, 'g5-stars', true);
  // 한 명이 끊겨도 나머지끼리 다음 라운드로 넘어가고, 설명 차례는 접속한 사람에게 간다.
  await drawers[0].page.close();
  await expect(describer.page.locator('#notice')).toContainText('연결이 끊겼어요');
  for (const p of players.filter((p) => p !== drawers[0])) await p.page.locator('[data-next]').click();
  await expect(drawers[1].page.getByRole('button', { name: '그림 펼치기' })).toBeVisible();
});

test('대기실에서 방장이 나가면 다음 사람이 시작할 수 있다', async ({ browser }) => {
  const { players } = await gather(browser, 3, 'pieces');
  await players[0].page.close();
  await players[1].page.getByRole('button', { name: '2명이서 시작하기' }).click();
  await expect(players[1].page.getByRole('button', { name: '그림 펼치기' })).toBeVisible();
  await expect(players[2].page.locator('.editor')).toBeVisible();
  expect(players[2].view().players).toHaveLength(2);
});
