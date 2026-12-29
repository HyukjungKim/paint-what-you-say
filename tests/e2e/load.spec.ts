import { expect, test } from '@playwright/test';

test('게임 파일을 한 번 못 받아도 스스로 다시 불러와 초대받은 방으로 간다', async ({ page }) => {
  let failed = 0;
  await page.route('**/assets/*.js', (route) => (failed++ ? route.continue() : route.abort()));
  await page.goto('/?room=9999');
  // 없는 방이라 첫 화면으로 돌아온다. 초대 링크의 방 번호를 잃지 않았다는 뜻이다.
  await expect(page.locator('.message')).toContainText('없는 방이에요');
  expect(failed).toBe(2);
});

test('계속 못 받으면 빈 화면 대신 다시 불러오기를 보여 준다', async ({ page }) => {
  await page.route('**/assets/*.js', (route) => route.abort());
  await page.goto('/');
  await expect(page.getByRole('heading', { name: '게임을 불러오지 못했어요' })).toBeVisible();
  await page.unroute('**/assets/*.js');
  await page.getByRole('button', { name: '다시 불러오기' }).click();
  await expect(page.getByRole('button', { name: '방 만들기' })).toBeVisible();
});
