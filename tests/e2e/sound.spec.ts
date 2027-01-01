import { expect, test, type Page } from '@playwright/test';
import { newPlayer, reveal, setup, stroke } from './helpers';

/** 실제로 재생을 시작한 소리 파일의 이름을 모은다. */
async function listen(page: Page): Promise<() => Promise<string[]>> {
  await page.addInitScript(() => {
    const heard: string[] = ((window as unknown as { heard: string[] }).heard = []);
    const names = new WeakMap<object, string>();
    const { fetch } = window;
    window.fetch = async (...args) => {
      const response = await fetch(...args);
      const name = /\/([a-z]+)(-[\w-]+)?\.mp3$/.exec(String(args[0]))?.[1];
      if (name) {
        const read = response.arrayBuffer.bind(response);
        response.arrayBuffer = async () => {
          const data = await read();
          names.set(data, name);
          return data;
        };
      }
      return response;
    };
    const decode = BaseAudioContext.prototype.decodeAudioData;
    BaseAudioContext.prototype.decodeAudioData = async function (data: ArrayBuffer) {
      const name = names.get(data)!;
      const buffer = await decode.call(this, data);
      names.set(buffer, name);
      return buffer;
    };
    const { start } = AudioBufferSourceNode.prototype;
    AudioBufferSourceNode.prototype.start = function (...args) {
      heard.push(names.get(this.buffer!)!);
      return start.apply(this, args);
    };
  });
  return () => page.evaluate(() => (window as unknown as { heard: string[] }).heard);
}

test('장면마다 어울리는 소리가 나고, 노래는 방장 폰에서만 나오며, 끄면 조용하다', async ({ browser }) => {
  const a = await newPlayer(browser);
  const b = await newPlayer(browser);
  const [host, guest] = [await listen(a.page), await listen(b.page)];
  const code = await setup(a, b, { mode: 'sketch' });

  // 대기실: 버튼, 들어오는 소리, 방장의 노래. 시작하면 종이 울린다.
  await expect.poll(host).toEqual(expect.arrayContaining(['tap', 'knock', 'polka', 'bell']));
  await expect.poll(guest).toContain('bell');
  expect(await guest()).not.toContain('polka');

  await a.page.getByRole('button', { name: '그림 펼치기' }).click();
  await expect.poll(host).toContain('turn');
  await stroke(b.page, [[150, 300], [650, 300], [650, 700], [150, 700]]);
  await expect.poll(guest).toContain('pencil');
  await b.page.getByRole('button', { name: '금지어 들었어요' }).click();
  await b.page.locator('[data-word]').first().click();
  await expect.poll(guest).toContain('buzz');
  await reveal(b.page);
  await expect.poll(guest).toContain('tear');
  await a.page.locator('[data-star="5"]').click();
  await expect.poll(guest).toEqual(expect.arrayContaining(['piano', 'clap']));

  // 효과음을 끄면 아무 소리도 나지 않고, 새로고침해도 꺼져 있다.
  await b.page.getByRole('button', { name: '소리 설정' }).click();
  await b.page.locator('label:has([data-hear=effects])').click();
  await b.page.getByRole('button', { name: '닫기' }).click();
  await b.page.waitForTimeout(700);
  const quiet = (await guest()).length;
  await b.page.getByRole('button', { name: '나란히 보기' }).click();
  await b.page.waitForTimeout(300);
  expect((await guest()).length).toBe(quiet);
  await b.page.reload();
  await b.page.getByRole('button', { name: '소리 설정' }).click();
  await expect(b.page.locator('[data-hear=effects]')).not.toBeChecked();
  expect(await guest()).toEqual([]);
  expect(code).toMatch(/^\d{4}$/);
});

test('소리 파일을 받지 못해도 게임은 그대로 된다', async ({ page }) => {
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await page.route('**/*.mp3', (route) => route.abort());
  await page.goto('/');
  await page.getByRole('button', { name: '혼자 해 보기' }).click();
  await page.getByRole('button', { name: '시작하기' }).click();
  await page.getByRole('button', { name: '그림 펼치기' }).click();
  await expect(page.locator('.board .picture')).toBeVisible();
  expect(errors).toEqual([]);
});
