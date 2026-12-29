import { expect, test, type Browser, type Page } from '@playwright/test';
import { inked, place, reveal, setup, stroke, watch } from './helpers';

const SCREENS = [
  ['세로 아이패드', 820, 1106],
  ['가로 아이패드', 1180, 746],
  ['작은 가로 아이패드', 1024, 690],
  ['노트북', 1366, 640],
  ['데스크톱', 1920, 970],
] as const;

const open = async (browser: Browser, width: number, height: number) => watch(await (await browser.newContext({ viewport: { width, height } })).newPage());

/** 스크롤 없이 모두 보이고, 버튼끼리 겹치지 않는다. */
async function fits(page: Page): Promise<void> {
  const { width, height } = page.viewportSize()!;
  const boxes = await page.locator('.play button, .play .board .paper, .play .forbidden li, .play .title').evaluateAll((els) =>
    els.map((e) => e.getBoundingClientRect()).filter((r) => r.width).map((r) => [r.left, r.top, r.right, r.bottom]),
  );
  for (const [i, [l, t, r, b]] of boxes.entries()) {
    expect(l).toBeGreaterThanOrEqual(0);
    expect(t).toBeGreaterThanOrEqual(0);
    expect(r).toBeLessThanOrEqual(width);
    expect(b).toBeLessThanOrEqual(height);
    for (const [l2, t2, r2, b2] of boxes.slice(i + 1)) expect(Math.min(r, r2) - Math.max(l, l2) > 1 && Math.min(b, b2) - Math.max(t, t2) > 1).toBe(false);
  }
  const paper = (await page.locator('.board .paper').boundingBox())!;
  expect(paper.width / paper.height).toBeCloseTo(0.8, 2);
  expect(paper.width).toBeGreaterThan(450);
}

for (const [name, width, height] of SCREENS)
  test(`폰과 ${name}, 함께 한다`, async ({ browser }) => {
    const phone = await open(browser, 390, 780);
    const wide = await open(browser, width, height);
    await setup(phone, wide);
    await expect(wide.page.locator('#desk .prop')).toHaveCount(8);
    await expect(phone.page.locator('#desk')).toHaveCount(0);

    // 폰이 설명하고 큰 화면이 만든다.
    await phone.page.getByRole('button', { name: '그림 펼치기' }).click();
    await expect(phone.page.locator('.forbidden li')).toHaveCount(3);
    for (const p of phone.view().describing!.pieces) await place(wide.page, p);
    await fits(wide.page);
    await reveal(wide.page);
    await expect(wide.page.locator('[data-score] strong')).toHaveText(/^(9\d|100)$/);
    expect(await wide.page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);

    // 큰 화면이 설명하고 폰이 만든다.
    await wide.page.locator('[data-next]').click();
    await phone.page.locator('[data-next]').click();
    await wide.page.getByRole('button', { name: '그림 펼치기' }).click();
    await expect(wide.page.locator('.forbidden li')).toHaveCount(3);
    await fits(wide.page);
    for (const p of wide.view().describing!.pieces) await place(phone.page, p);
    await reveal(phone.page);
    await expect(phone.page.locator('[data-score] strong')).toHaveText(/^(9\d|100)$/);
  });

test('아이패드에서 손바닥이 먼저 닿아도 펜으로 그은 것만 남고, 화면을 돌려도 그림이 그대로다', async ({ browser }) => {
  const phone = await open(browser, 390, 780);
  const pad = await open(browser, 1180, 746);
  await setup(phone, pad, { mode: 'sketch' });
  const { page } = pad;
  await fits(page);
  await expect(page.locator('[data-hint]')).toBeVisible();
  await page.locator('.sketch canvas').evaluate((c) => {
    c.setPointerCapture = () => {};
    const box = c.getBoundingClientRect();
    const fire = (type: string, id: number, pointerType: string, x: number, y: number) =>
      c.dispatchEvent(new PointerEvent(type, { pointerId: id, pointerType, clientX: box.left + (x / 800) * box.width, clientY: box.top + (y / 1000) * box.height, bubbles: true }));
    fire('pointerdown', 5, 'touch', 600, 800);
    fire('pointermove', 5, 'touch', 640, 800);
    fire('pointerdown', 6, 'pen', 200, 300);
    fire('pointermove', 5, 'touch', 700, 800);
    fire('pointermove', 6, 'pen', 300, 300);
    fire('pointermove', 6, 'pen', 400, 300);
    fire('pointerup', 6, 'pen', 400, 300);
    fire('pointerup', 5, 'touch', 700, 800);
  });
  const only = async () => {
    expect(await inked(page, '.sketch canvas', 300, 300)).toBe(true);
    expect(await inked(page, '.sketch canvas', 620, 800)).toBe(false);
  };
  await only();
  await expect(page.locator('[data-hint]')).toBeHidden();
  await page.setViewportSize({ width: 820, height: 1106 });
  await only();
  await fits(page);
  await stroke(page, [[200, 600], [400, 600]]);
  expect(await inked(page, '.sketch canvas', 300, 600)).toBe(true);
});

test('넓은 화면용 규칙은 폰에 적용되지 않는다', async ({ browser }) => {
  for (const [width, height] of [[360, 640], [390, 780], [430, 932], [844, 390], [932, 430]]) {
    const { page } = await open(browser, width, height);
    await page.goto('/');
    await expect(page.getByRole('button', { name: '방 만들기' })).toBeVisible();
    const rules = await page.evaluate(() => [...document.styleSheets].flatMap((s) => [...s.cssRules]).filter((r): r is CSSMediaRule => r instanceof CSSMediaRule && /700px/.test(r.media.mediaText) && /min-width|width >=/.test(r.media.mediaText)).map((r) => matchMedia(r.media.mediaText).matches));
    expect(rules.length).toBeGreaterThanOrEqual(4);
    expect(rules).not.toContain(true);
    await expect(page.locator('#desk')).toHaveCount(0);
    await page.context().close();
  }
});
