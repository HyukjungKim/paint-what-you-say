import { expect, test } from '@playwright/test';
import { inked, newPlayer, reveal, setup, stroke, watch } from './helpers';

const SHOTS = process.env.SHOTS;

test('손그림으로 6라운드를 끝까지 하고, 양쪽이 끊겼다 돌아온다', async ({ browser }) => {
  const a = await newPlayer(browser);
  const b = await newPlayer(browser);
  const shot = async (page: typeof a.page, name: string) => SHOTS && (await page.screenshot({ path: `${SHOTS}/${name}.png` }));
  await setup(a, b, { mode: 'sketch' });
  const titles = new Set<string>();
  let epics = 0;

  for (let round = 0; round < 6; round++) {
    const [describer, drawer] = round % 2 ? [b, a] : [a, b];
    await expect(describer.page.getByRole('button', { name: '그림 펼치기' })).toBeVisible();
    const [describerFrom, drawerFrom] = [describer.log.length, drawer.log.length];
    await describer.page.getByRole('button', { name: '그림 펼치기' }).click();
    await expect(describer.page.locator('.board .picture path[stroke^="url(#pen"]')).not.toHaveCount(0);
    const { title, forbidden } = describer.view().describing!;
    titles.add(title);
    const { epic } = drawer.view();
    if (epic) {
      epics++;
      expect(round).toBeGreaterThan(0);
      await expect(drawer.page.locator('[data-hint]')).toContainText('갑자기 대작이에요!');
      await expect(describer.page.locator('.board .picture mask')).not.toHaveCount(0);
    }
    if (!round) await shot(describer.page, 's1-describer');

    const page = () => drawer.page;
    const pen = (n: number) => page().locator(`[data-pen="${n}"]`).click();
    await page().locator('[data-width="1"]').click();
    await stroke(page(), [[150, 300], [650, 300], [650, 700], [150, 700], [150, 300]]);
    await pen(1);
    await stroke(page(), [[250, 450], [400, 560], [550, 450]]);
    expect(await inked(page(), '.sketch canvas', 400, 300)).toBe(true);

    if (round === 0) {
      // 지우개로 가운데를 지웠다가 되돌린다.
      await pen(3);
      await stroke(page(), [[400, 200], [400, 400]]);
      expect(await inked(page(), '.sketch canvas', 400, 300)).toBe(false);
      await page().locator('[data-undo]').click();
      expect(await inked(page(), '.sketch canvas', 400, 300)).toBe(true);
      await pen(2);
      await page().locator('[data-width="0"]').click();
      await stroke(page(), [[300, 850], [500, 850]]);
      await shot(page(), 's2-drawer');
      await page().getByRole('button', { name: '금지어 들었어요' }).click();
      await page().locator(`[data-word="${forbidden[0]}"]`).click();
      await expect(page().locator('#toast')).toContainText('기록했어요');
    }
    if (round === 1) {
      // 새로고침해도 그리던 그림과 되돌리기가 남는다.
      await page().waitForTimeout(400);
      await page().reload();
      await expect(page().locator('.sketch')).toBeVisible();
      expect(await inked(page(), '.sketch canvas', 400, 300)).toBe(true);
      await page().locator('[data-undo]').click();
      await expect.poll(() => inked(page(), '.sketch canvas', 325, 505)).toBe(false);
    }
    if (round === 2) {
      const context = describer.page.context();
      await describer.page.close();
      await expect(page().locator('#notice')).toContainText('연결이 끊겼어요');
      const back = watch(await context.newPage());
      await back.page.goto('/');
      await back.page.getByRole('button', { name: '이어하기' }).click();
      await expect(back.page.locator('.title')).toHaveText(title);
      Object.assign(describer, back);
      await expect(page().locator('#notice')).toBeHidden();
    }
    if (round === 3) {
      // 보내던 획이 사라지고 연결이 끊겨도, 그 사이 그린 것까지 다시 전해진다.
      await page().evaluate(() => {
        const send = WebSocket.prototype.send;
        WebSocket.prototype.send = function () {
          WebSocket.prototype.send = send;
          this.close();
        };
      });
      await stroke(page(), [[200, 800], [600, 800]]);
      await page().waitForTimeout(250);
      await stroke(page(), [[200, 900], [600, 900]]);
    }
    await page().waitForTimeout(300);

    if (round !== 2) expect(describer.log.slice(describerFrom).filter((m) => m.startsWith('{"t":"ink"'))).toEqual([]);
    const seen = drawer.log.slice(drawerFrom).join();
    expect(seen).not.toContain(title);
    expect(seen).not.toContain('<path');

    await reveal(page());
    // 숨겨진 원본과 이름이 겹치면 빗금이 그림 밖으로 넘친다.
    if (epic) {
      await expect(describer.page.locator('.over .picture mask')).not.toHaveCount(0);
      const ids = await describer.page.locator('[id^=epic]').evaluateAll((els) => els.map((e) => e.id));
      expect(new Set(ids).size).toBe(ids.length);
    }
    for (const { page } of [a, b]) {
      await expect(page.locator('.title')).toHaveText(title);
      expect(await inked(page, '[data-top] canvas', 400, 300)).toBe(true);
      if (round === 1) expect(await inked(page, '[data-top] canvas', 325, 505)).toBe(false);
      if (round === 3) for (const y of [800, 900]) expect(await inked(page, '[data-top] canvas', 400, y)).toBe(true);
      await expect(page.locator('[data-next]')).toBeDisabled();
    }
    // 한 사람이 고르면 양쪽에 보이고, 다른 사람이 바꿀 수 있다.
    await a.page.locator('[data-star="2"]').click();
    await expect(b.page.locator('[data-star].on')).toHaveCount(2);
    await b.page.locator('[data-star="4"]').click();
    await expect(a.page.locator('.score strong')).toHaveText(round === 0 ? '75' : '80');
    if (!round) await shot(a.page, 's3-result');
    for (const { page } of [a, b]) await page.locator('[data-next]').click();
  }

  expect(epics).toBe(1);
  expect(titles.size).toBe(6);
  for (const { page } of [a, b]) {
    await expect(page.locator('.wall li')).toHaveCount(6);
    for (let i = 0; i < 6; i++) expect(await inked(page, `[data-ink^="${i}:"]`, 400, 300)).toBe(true);
  }
  // 전시회에서 새로고침해도 여섯 장이 그대로 보인다.
  await b.page.reload();
  await expect(b.page.locator('.wall li')).toHaveCount(6);
  expect(await inked(b.page, '[data-ink^="0:"]', 400, 300)).toBe(true);
  await expect(a.page.getByRole('button', { name: '이미지로 저장' })).toBeEnabled();
  await a.page.evaluate(() => Object.defineProperty(navigator, 'canShare', { value: undefined }));
  const [download] = await Promise.all([a.page.waitForEvent('download'), a.page.getByRole('button', { name: '이미지로 저장' }).click()]);
  if (SHOTS) await download.saveAs(`${SHOTS}/s4-saved.png`);
  await a.page.getByRole('button', { name: '한 판 더' }).click();
  await expect(b.page.locator('[data-code]')).toBeVisible();
  if (SHOTS) await a.page.screenshot({ path: `${SHOTS}/s5-lobby.png`, fullPage: true });
});

test('손가락으로 그리는 동안 화면이 움직이거나 커지지 않고, 두 번째 손가락은 무시한다', async ({ browser }) => {
  const a = await newPlayer(browser);
  const b = await newPlayer(browser);
  await setup(a, b, { mode: 'sketch' });
  const { page } = b;
  await page.setViewportSize({ width: 360, height: 640 });
  const box = (await page.locator('.sketch canvas').boundingBox())!;
  const cdp = await page.context().newCDPSession(page);
  const touch = (type: 'touchStart' | 'touchMove' | 'touchEnd', points: [number, number][]) =>
    cdp.send('Input.dispatchTouchEvent', { type, touchPoints: points.map(([x, y], id) => ({ x: box.x + (x / 800) * box.width, y: box.y + (y / 1000) * box.height, id })) });
  await touch('touchStart', [[400, 900]]);
  for (let y = 850; y >= 100; y -= 50) await touch('touchMove', [[400, y]]);
  await touch('touchStart', [[400, 100], [700, 500]]);
  for (let x = 660; x >= 500; x -= 40) await touch('touchMove', [[400, 100], [x, 900 - x]]);
  await touch('touchEnd', []);
  expect(await page.evaluate(() => [scrollX, scrollY, visualViewport!.scale, visualViewport!.offsetTop])).toEqual([0, 0, 1, 0]);
  expect(await inked(page, '.sketch canvas', 400, 500)).toBe(true);
  expect(await inked(page, '.sketch canvas', 620, 280)).toBe(false);
  for (const button of await page.locator('.play button').all()) {
    const b = (await button.boundingBox())!;
    expect(b.x).toBeGreaterThanOrEqual(0);
    expect(b.x + b.width).toBeLessThanOrEqual(360);
    expect(b.y + b.height).toBeLessThanOrEqual(640);
  }
});
