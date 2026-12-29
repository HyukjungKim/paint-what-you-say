import { expect, test } from '@playwright/test';
import { newPlayer, place, reveal, setup, toScreen, watch } from './helpers';

const SHOTS = process.env.SHOTS;

test('창 두 개로 6라운드를 끝까지 하고, 중간에 양쪽이 끊겼다 돌아온다', async ({ browser }) => {
  const a = await newPlayer(browser);
  const b = await newPlayer(browser);
  const shot = async (page: typeof a.page, name: string) => SHOTS && (await page.screenshot({ path: `${SHOTS}/${name}.png` }));
  await a.page.goto('/');
  await shot(a.page, '01-home');
  await setup(a, b, { level: 'normal' });

  for (let round = 0; round < 6; round++) {
    const [describer, drawer] = round % 2 ? [b, a] : [a, b];
    await expect(describer.page.getByRole('button', { name: '그림 펼치기' })).toBeVisible();
    if (!round) await shot(describer.page, '03-cover');
    const [describerFrom, drawerFrom] = [describer.log.length, drawer.log.length];
    await describer.page.getByRole('button', { name: '그림 펼치기' }).click();
    await expect(describer.page.locator('.forbidden li')).toHaveCount(3);
    const { pieces, title, forbidden } = describer.view().describing!;
    if (!round) await shot(describer.page, '04-describer');

    const half = Math.ceil(pieces.length / 2);
    for (const p of pieces.slice(0, half)) await place(drawer.page, p);

    if (round === 1) {
      // 만들던 사람이 새로고침해도 그리던 그림이 그대로 남는다.
      await drawer.page.waitForTimeout(400);
      await drawer.page.reload();
      await expect(drawer.page.locator('[data-layer] path')).toHaveCount(half * 3);
    }
    if (round === 2) {
      // 설명하던 사람이 창을 닫으면 상대에게 알리고, 새 창에서 같은 자리로 돌아온다.
      const context = describer.page.context();
      await describer.page.close();
      await expect(drawer.page.locator('#notice')).toContainText('연결이 끊겼어요');
      const back = watch(await context.newPage());
      await back.page.goto('/');
      await back.page.getByRole('button', { name: '이어하기' }).click();
      await expect(back.page.locator('.title')).toHaveText(title);
      await expect(drawer.page.locator('#notice')).toBeHidden();
      Object.assign(describer, back);
    }
    if (round === 3) {
      // 인터넷이 끊긴 동안 만든 조각도 다시 이어지면 전해진다.
      await drawer.page.evaluate(() => {
        const send = WebSocket.prototype.send;
        WebSocket.prototype.send = function (data) {
          this.close();
          WebSocket.prototype.send = send;
          void data;
        };
      });
    }
    for (const p of pieces.slice(half)) await place(drawer.page, p);

    if (round === 0) {
      await shot(drawer.page, '05-drawer');
      await drawer.page.getByRole('button', { name: '금지어 들었어요' }).click();
      await shot(drawer.page, '06-words');
      await drawer.page.locator(`[data-word="${forbidden[0]}"]`).click();
      await expect(drawer.page.locator('#toast')).toContainText('기록했어요');
    }
    if (round === 4) {
      // 하나를 엉뚱한 곳으로 옮긴다.
      const p = pieces[pieces.length - 1];
      const from = await toScreen(drawer.page, p.x, p.y);
      await drawer.page.mouse.move(from.x, from.y);
      await drawer.page.mouse.down();
      await drawer.page.mouse.move(from.x + 50, from.y + 40, { steps: 4 });
      await drawer.page.mouse.up();
    }
    await drawer.page.waitForTimeout(round === 3 ? 2500 : 300);
    await expect(drawer.page.locator('#notice')).toBeHidden();

    // 공개 전에 오간 내용에 비밀이 없어야 한다.
    if (round !== 2) expect(describer.log.slice(describerFrom).join()).not.toContain('"words"');
    const seen = drawer.log.slice(drawerFrom).join();
    expect(seen).not.toContain(title);
    expect(seen).not.toContain('"describing"');

    await reveal(drawer.page);
    for (const { page } of [a, b]) await expect(page.locator('.title')).toHaveText(title);
    const score = Number(await a.page.locator('.score strong').textContent());
    if (round === 0) expect(score).toBe(95);
    else if (round === 4) expect(score).toBeLessThan(100);
    else expect(score, `${round + 1}라운드 ${JSON.stringify([pieces, a.view().result!.entries[0].pieces])}`).toBe(100);
    if (round === 4) {
      await expect(a.page.locator('.ring')).toHaveCount(2);
      await shot(a.page, '07-result');
      await a.page.getByRole('button', { name: '겹쳐 보기' }).click();
      await a.page.locator('[data-blend]').fill('50');
      await shot(a.page, '08-overlay');
    }
    for (const { page } of [a, b]) await page.locator('[data-next]').click();
  }

  for (const { page } of [a, b]) await expect(page.locator('.wall li')).toHaveCount(6);
  if (SHOTS) await a.page.screenshot({ path: `${SHOTS}/09-gallery.png`, fullPage: true });
  await expect(a.page.getByRole('button', { name: '이미지로 저장' })).toBeEnabled();
  await a.page.evaluate(() => Object.defineProperty(navigator, 'canShare', { value: undefined }));
  const [download] = await Promise.all([a.page.waitForEvent('download'), a.page.getByRole('button', { name: '이미지로 저장' }).click()]);
  expect(download.suggestedFilename()).toContain('.png');
  if (SHOTS) await download.saveAs(`${SHOTS}/10-saved.png`);
  await b.page.getByRole('button', { name: '한 판 더' }).click();
  await expect(a.page.getByRole('button', { name: '시작하기' })).toBeEnabled();
});

test('같은 브라우저의 창 두 개도 서로 다른 자리에 앉고, 꽉 찬 방에는 들어가지 못한다', async ({ browser }) => {
  const context = await browser.newContext();
  const a = watch(await context.newPage());
  const b = watch(await context.newPage());
  const code = await setup(a, b);
  await expect(a.page.getByRole('button', { name: '그림 펼치기' })).toBeVisible();
  await expect(b.page.locator('.editor')).toBeVisible();
  await b.page.reload();
  await expect(b.page.locator('.editor')).toBeVisible();
  await expect(a.page.getByRole('button', { name: '그림 펼치기' })).toBeVisible();

  const c = await newPlayer(browser);
  await c.page.goto(`/?room=${code}`);
  await expect(c.page.locator('.message')).toContainText('이미 시작한 방');
  // 자리를 잃은 기기는 남은 사람이 허락하면 들어온다.
  await b.page.close();
  await c.page.goto(`/?room=${code}`);
  await a.page.getByRole('button', { name: '허락' }).click();
  await expect(c.page.locator('.editor')).toBeVisible();
});

test('손가락으로 옮기고 두 손가락으로 돌려도 화면이 움직이거나 커지지 않는다', async ({ browser }) => {
  const a = await newPlayer(browser);
  const b = await newPlayer(browser);
  await setup(a, b);
  const { page } = b;
  await page.locator('[data-shape=half]').tap();
  const cdp = await page.context().newCDPSession(page);
  const touch = (type: 'touchStart' | 'touchMove' | 'touchEnd', points: { x: number; y: number }[]) =>
    cdp.send('Input.dispatchTouchEvent', { type, touchPoints: points.map((p, id) => ({ ...p, id })) });
  const position = () => page.evaluate(() => [scrollX, scrollY, visualViewport!.scale, visualViewport!.offsetTop]);
  const at = await toScreen(page, 352, 452);

  await touch('touchStart', [at]);
  for (let i = 1; i <= 8; i++) await touch('touchMove', [{ x: at.x, y: at.y - i * 14 }]);
  await touch('touchEnd', []);
  expect(await position()).toEqual([0, 0, 1, 0]);

  const c = { x: at.x, y: at.y - 112 };
  const fingers = (r: number, deg: number) => {
    const [dx, dy] = [Math.cos((deg * Math.PI) / 180) * r, Math.sin((deg * Math.PI) / 180) * r];
    return [{ x: c.x - dx, y: c.y - dy }, { x: c.x + dx, y: c.y + dy }];
  };
  await touch('touchStart', [c]);
  await touch('touchStart', fingers(40, 0));
  for (let i = 1; i <= 9; i++) await touch('touchMove', fingers(40 + i * 4, i * 10));
  await touch('touchEnd', []);
  expect(await position()).toEqual([0, 0, 1, 0]);

  await page.waitForTimeout(400);
  await page.reload();
  await expect(page.locator('.editor')).toBeVisible();
  const [piece] = b.view().drawing!.pieces;
  expect(piece.y).toBeLessThan(300);
  expect(piece.rot).toBe(90);
  expect(piece.size).toBeGreaterThan(2);
  // 작은 폰에서도 모든 버튼이 화면 안에 있다.
  await page.setViewportSize({ width: 360, height: 640 });
  for (const button of await page.locator('.play button').all()) {
    const box = (await button.boundingBox())!;
    expect(box.x).toBeGreaterThanOrEqual(0);
    expect(box.x + box.width).toBeLessThanOrEqual(360);
    expect(box.y + box.height).toBeLessThanOrEqual(640);
  }
  if (SHOTS) await page.screenshot({ path: `${SHOTS}/11-small.png` });
});

test('3분이 지나면 마무리 20초를 주고 공개한다. 끊긴 동안에는 시간이 멈춘다', async ({ browser }) => {
  const a = await newPlayer(browser);
  const b = await newPlayer(browser);
  await setup(a, b, { timed: true });
  await expect(b.page.locator('[data-clock]')).toHaveText('3:00');
  await a.page.getByRole('button', { name: '그림 펼치기' }).click();
  const began = Date.now();
  await expect(b.page.locator('[data-clock]')).toHaveText('2:55', { timeout: 10_000 });

  const context = b.page.context();
  await b.page.close();
  await expect(a.page.locator('[data-clock]')).toHaveClass(/stopped/);
  const stopped = await a.page.locator('[data-clock]').textContent();
  await a.page.waitForTimeout(6000);
  expect(await a.page.locator('[data-clock]').textContent()).toBe(stopped);
  const back = watch(await context.newPage());
  await back.page.goto('/');
  await back.page.getByRole('button', { name: '이어하기' }).click();
  await back.page.locator('[data-shape=star]').click();

  await expect(back.page.locator('[data-clock]')).toContainText('마무리', { timeout: 200_000 });
  await expect(back.page.locator('.editor')).toBeVisible();
  await expect(back.page.locator('.result, #app.result')).toBeVisible({ timeout: 25_000 });
  const seconds = (Date.now() - began) / 1000;
  expect(seconds).toBeGreaterThan(204);
  expect(seconds).toBeLessThan(215);
  expect(back.view().result!.entries[0].pieces).toHaveLength(1);
});
