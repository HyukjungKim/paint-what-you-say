import { expect, test } from '@playwright/test';
import { newPlayer, toScreen } from './helpers';

for (const [name, width, height] of [['폰', 390, 780], ['아이패드', 1180, 746]] as const)
  test(`손가락으로 조각을 움직인 뒤 바로 누르는 버튼도 먹는다: ${name}`, async ({ browser }) => {
    const { page } = await newPlayer(browser);
    await page.setViewportSize({ width, height });
    await page.goto('/');
    for (const button of ['혼자 해 보기', '시작하기', '그림 펼치기', '덮고 만들기']) await page.getByRole('button', { name: button }).tap();
    await expect(page.locator('[data-hint]')).toContainText('조각을 눌러 꺼내세요');
    await page.locator('[data-shape=square]').tap();
    await expect(page.locator('[data-hint]')).toBeHidden();
    const cdp = await page.context().newCDPSession(page);
    const drag = async (from: { x: number; y: number }, dx: number, dy: number) => {
      const at = (t: number) => [{ x: from.x + dx * t, y: from.y + dy * t, id: 0 }];
      await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: at(0) });
      for (let i = 1; i <= 8; i++) await cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: at(i / 8) });
      await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
    };
    const handle = async (kind: string) => {
      const box = (await page.locator(`[data-handle=${kind}] circle`).nth(1).boundingBox())!;
      return { x: box.x + box.width / 2, y: box.y + box.height / 2 };
    };
    const pieces = page.locator('[data-layer] > path');
    const copies = async (count: number) => {
      await page.locator('[data-tool=copy]').tap();
      await expect(pieces).toHaveCount(count * 3);
    };
    await drag(await toScreen(page, 352, 452), 60, 60);
    await copies(2);
    await drag(await handle('rotate'), 50, 40);
    await expect(page.locator('.selection')).toHaveAttribute('aria-label', /네모/);
    await copies(3);
    await drag(await handle('resize'), 40, 0);
    await copies(4);
    await page.keyboard.press('Control+z');
    await expect(pieces).toHaveCount(9);
  });
