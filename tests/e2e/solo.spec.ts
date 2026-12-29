import { expect, test } from '@playwright/test';
import { newPlayer, place, reveal, stroke } from './helpers';

const SHOTS = process.env.SHOTS;

for (const mode of ['pieces', 'sketch'])
  test(`혼자 해 보기: ${mode} 6라운드를 끝까지 하고, 중간에 새로고침해도 이어진다`, async ({ browser }) => {
    const me = await newPlayer(browser);
    const { page } = me;
    const errors: string[] = [];
    page.on('pageerror', (e) => errors.push(e.message));
    const shot = async (name: string) => SHOTS && (await page.screenshot({ path: `${SHOTS}/${mode}-${name}.png` }));
    await page.setViewportSize({ width: 360, height: 640 });
    await page.goto('/');
    await shot('0');
    await page.getByRole('button', { name: '혼자 해 보기' }).click();
    await page.locator(`label:has([value=${mode}])`).click();
    await expect(page.locator(`[value=${mode}]`)).toBeChecked();
    await shot('1');
    // 다른 사람은 들어오지 못한다.
    const other = await newPlayer(browser);
    await other.page.goto(`/?room=${me.view().code}`);
    await expect(other.page.locator('.message')).toContainText('다 찬 방');
    await page.getByRole('button', { name: '시작하기' }).click();

    for (let round = 0; round < 6; round++) {
      await page.getByRole('button', { name: '그림 펼치기' }).click();
      await expect(page.locator('.board .picture')).toBeVisible();
      if (!round) await shot('2');
      const { pieces, title } = me.view().describing!;
      await page.getByRole('button', { name: '덮고 만들기' }).click();
      await expect(page.locator('.editor')).toBeVisible();
      if (mode === 'pieces') for (const p of pieces) await place(page, p);
      else await stroke(page, [[200, 300], [600, 700]]);
      if (!round) {
        await page.getByRole('button', { name: '원본 다시 보기' }).click();
        await expect(page.locator('#sheet .title, #sheet h2')).toHaveText(title);
        await shot('3');
        await page.getByRole('button', { name: '덮고 계속하기' }).click();
        await page.waitForTimeout(300);
        await page.reload();
        await expect(page.locator('.editor')).toBeVisible();
        await shot('4');
        // 화면 아래 버튼까지 스크롤 없이 다 보인다.
        expect(await page.evaluate(() => document.documentElement.scrollHeight - innerHeight)).toBeLessThanOrEqual(0);
      }
      await reveal(page);
      await expect(page.locator('.title')).toHaveText(title);
      if (mode === 'sketch') await page.locator('[data-star="5"]').click();
      await expect(page.locator('.score strong')).toHaveText('100');
      if (!round) await shot('5');
      await page.locator('[data-next]').click();
    }
    await expect(page.locator('.wall li')).toHaveCount(6);
    const download = page.waitForEvent('download');
    await page.getByRole('button', { name: '이미지로 저장' }).click();
    await download;
    await page.getByRole('button', { name: '나가기' }).click();
    await page.locator('[data-leave]').click();
    await expect(page.getByRole('button', { name: '방 만들기' })).toBeVisible();
    await expect(page.locator('[data-last]')).toHaveCount(0);
    expect(errors).toEqual([]);
  });
