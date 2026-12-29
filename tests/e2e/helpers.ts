import { expect, type Browser, type Page } from '@playwright/test';
import type { GameView, ServerMessage } from '../../src/shared/protocol';
import type { Piece } from '../../src/shared/shapes';

export interface Player {
  page: Page;
  /** 서버가 이 창에 보낸 모든 메시지 */
  log: string[];
  view: () => GameView;
}

export function watch(page: Page): Player {
  const log: string[] = [];
  let last: GameView | null = null;
  page.on('websocket', (ws) =>
    ws.on('framereceived', ({ payload }) => {
      const text = String(payload);
      if (!text.startsWith('{')) return;
      log.push(text);
      const message = JSON.parse(text) as ServerMessage;
      if (message.t === 'view') last = message.view;
    }),
  );
  return { page, log, view: () => last! };
}

export async function newPlayer(browser: Browser): Promise<Player> {
  const context = await browser.newContext();
  return watch(await context.newPage());
}

/** 도화지 좌표를 화면 좌표로 바꾼다. */
export async function toScreen(page: Page, x: number, y: number) {
  return page.locator('.editor .board svg').evaluate(
    (svg, [px, py]) => {
      const m = (svg as SVGSVGElement).getScreenCTM()!;
      return { x: m.a * px + m.c * py + m.e, y: m.b * px + m.d * py + m.f };
    },
    [x, y],
  );
}

/** 사람처럼 상자에서 끌어다 놓고, 버튼으로 색과 크기와 각도를 맞춘다. */
export async function place(page: Page, piece: Piece): Promise<void> {
  const tray = (await page.locator(`[data-shape=${piece.shape}]`).boundingBox())!;
  const to = await toScreen(page, piece.x, piece.y);
  await page.mouse.move(tray.x + tray.width / 2, tray.y + tray.height / 2);
  await page.mouse.down();
  await page.mouse.move(to.x, to.y, { steps: 4 });
  await page.mouse.up();
  await page.locator(`[data-color="${piece.color}"]`).click();
  for (let s = 2; s < piece.size; s++) await page.locator('[data-tool=bigger]').click();
  for (let s = 2; s > piece.size; s--) await page.locator('[data-tool=smaller]').click();
  const left = piece.rot > 180;
  for (let i = 0; i < (left ? 360 - piece.rot : piece.rot) / 15; i++) await page.locator(`[data-tool=${left ? 'left' : 'right'}]`).click();
}

export async function setup(host: Player, guest: Player, options: { mode?: string; level?: string; timed?: boolean } = {}): Promise<string> {
  await host.page.goto('/');
  await host.page.getByRole('button', { name: '방 만들기' }).click();
  const code = (await host.page.locator('[data-code]').textContent({ timeout: 10_000 }))!;
  await guest.page.goto('/');
  await guest.page.locator('#code').fill(code);
  await guest.page.getByRole('button', { name: '들어가기' }).click();
  await expect(host.page.locator('[data-people] li:not(.empty)')).toHaveCount(2);
  if (options.mode) await host.page.locator(`label:has([value=${options.mode}])`).click();
  if (options.level) await host.page.locator(`label:has([value=${options.level}])`).click();
  if (options.timed) await host.page.locator('.switch').click();
  await expect(guest.page.locator(`[value=${options.level ?? 'easy'}]`)).toBeChecked();
  await expect(guest.page.locator(`[value=${options.mode ?? 'pieces'}]`)).toBeChecked();
  await host.page.getByRole('button', { name: '시작하기' }).click();
  return code;
}

export const reveal = async (page: Page) => {
  await page.getByRole('button', { name: /^다 (만들|그렸)/ }).click();
  await page.locator('[data-reveal]').click();
};

/** 도화지 좌표를 따라 마우스로 한 획을 긋는다. */
export async function stroke(page: Page, points: [number, number][]): Promise<void> {
  const box = (await page.locator('.sketch canvas').boundingBox())!;
  const at = ([x, y]: [number, number]) => [box.x + (x / 800) * box.width, box.y + (y / 1000) * box.height] as const;
  await page.mouse.move(...at(points[0]));
  await page.mouse.down();
  for (const p of points.slice(1)) await page.mouse.move(...at(p), { steps: 6 });
  await page.mouse.up();
}

/** 도화지의 한 점에 색이 묻어 있는지 */
export const inked = (page: Page, selector: string, x: number, y: number) =>
  page.locator(selector).first().evaluate((el, [px, py]) => {
    const c = el as HTMLCanvasElement;
    // 넓은 화면의 도화지는 더 촘촘하다.
    const fine = c.width / 800;
    return c.getContext('2d')!.getImageData(px * fine, py * fine, 1, 1).data[3] > 100;
  }, [x, y]);
