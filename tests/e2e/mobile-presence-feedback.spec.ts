import { expect, test, type BrowserContext, type Page } from "@playwright/test";
import { randomBytes } from "node:crypto";

import { cleanupTempUsers } from "../../scripts/e2e/cleanup-temp-users.mjs";
import { createTempUsers, readAdminConfig } from "../../scripts/e2e/create-temp-users.mjs";

type User = { email: string; password: string; nickname: string; preferredLanguage: string };

async function login(page: Page, baseUrl: string, user: User) {
  await page.goto(`${baseUrl}/login`);
  const form = page.locator("form").filter({ has: page.locator('input[type="email"]') }).first();
  await form.locator('input[type="email"]').fill(user.email);
  await form.locator('input[type="password"]').fill(user.password);
  await form.locator('button[type="submit"]').click();
  await page.waitForURL(/\/sketchfy\/(lobby|profile)$/, { timeout: 20_000 });
}

async function createProfile(page: Page, baseUrl: string, user: User) {
  await page.goto(`${baseUrl}/profile`);
  const form = page.locator(".profile-form").first();
  await expect(form).toBeVisible({ timeout: 10_000 });
  await form.locator('input[name="nickname"], input').first().fill(user.nickname);
  await form.locator('select[name="preferred_language"], select').first().selectOption(user.preferredLanguage);
  await form.locator('button[type="submit"]').click();
  await page.waitForURL(/\/sketchfy\/lobby$/, { timeout: 20_000 });
}

test("six mobile players remain identifiable and answers have explicit feedback", async ({ browser, baseURL }) => {
  const config = await readAdminConfig({ removeAfterRead: false });
  const { admin, session } = await createTempUsers(config, undefined, { persistSession: false, userCount: 6 });
  const contexts: BrowserContext[] = [];
  const pages: Page[] = [];
  try {
    for (let index = 0; index < session.users.length; index += 1) {
      const context = await browser.newContext({
        viewport: index % 2 === 0 ? { width: 390, height: 844 } : { width: 412, height: 915 },
        locale: "ko-KR",
        timezoneId: "Asia/Seoul",
      });
      contexts.push(context);
      pages.push(await context.newPage());
    }
    await Promise.all(session.users.map((user, index) => login(pages[index], baseURL!, user)));
    await Promise.all(session.users.map((user, index) => createProfile(pages[index], baseURL!, user)));

    const suffix = randomBytes(3).toString("hex");
    const roomName = `Mobile Six ${suffix}`;
    const host = pages[0];
    await host.locator('[data-testid="lobby-page"] .lobby-actions button').first().click();
    const modal = host.getByTestId("create-room-modal");
    await modal.locator("input").first().fill(roomName);
    const numeric = modal.locator('input[inputmode="numeric"]');
    await numeric.nth(0).fill("6");
    await numeric.nth(1).fill("1");
    await numeric.nth(2).fill("180");
    await modal.locator('button[type="submit"]').click();
    await host.waitForURL(/\/room\//, { timeout: 20_000 });
    const roomId = new URL(host.url()).pathname.split("/").at(-1)!;
    session.roomIds = [roomId];

    for (const guest of pages.slice(1)) {
      await guest.goto(`${baseURL}/lobby`);
      await guest.locator(".public-room-section .section-heading button").click();
      const card = guest.locator(`[data-room-name="${roomName}"]`);
      await expect(card).toBeVisible({ timeout: 15_000 });
      await card.locator('button[type="button"]').click();
      await expect(guest.getByTestId("waiting-room")).toBeVisible({ timeout: 15_000 });
      await guest.locator(".waiting-actions button").last().click();
    }
    await admin.from("sketchfy_rooms").update({ is_test: true }).eq("id", roomId);
    await expect(host.locator('[data-testid="player-slot"][data-ready="true"]')).toHaveCount(5, { timeout: 20_000 });
    await host.locator(".waiting-actions button").last().click();
    await Promise.all(pages.map((page) => expect(page.getByTestId("live-game")).toBeVisible({ timeout: 25_000 })));

    for (const page of pages) {
      const rows = page.getByTestId("score-row");
      await expect(rows).toHaveCount(6);
      for (let index = 0; index < 6; index += 1) await expect(rows.nth(index)).toBeVisible();
      const layout = await page.evaluate(() => {
        const panel = document.querySelector(".score-panel")?.getBoundingClientRect();
        const rows = [...document.querySelectorAll<HTMLElement>('[data-testid="score-row"]')].map((row) => {
          const rect = row.getBoundingClientRect();
          return { left: rect.left, right: rect.right, top: rect.top, bottom: rect.bottom, name: row.dataset.playerName };
        });
        return { panel: panel && { left: panel.left, right: panel.right, top: panel.top, bottom: panel.bottom }, rows, viewportWidth: innerWidth, overflow: document.documentElement.scrollWidth - innerWidth };
      });
      expect(layout.rows).toHaveLength(6);
      expect(layout.overflow).toBeLessThanOrEqual(0);
      expect(layout.rows.every((row) => row.left >= 0 && row.right <= layout.viewportWidth && row.bottom > row.top && Boolean(row.name))).toBe(true);
    }

    const sender = pages[1];
    const receiver = pages[2];
    await sender.getByRole("tab", { name: "채팅" }).click();
    await sender.locator(".chat-composer input").fill("모바일 말풍선 확인");
    await sender.locator('.chat-composer button[type="submit"]').click();
    const bubble = receiver.getByTestId("player-chat-bubble");
    await expect(bubble).toBeVisible({ timeout: 10_000 });
    const collision = await bubble.evaluate((element) => {
      const row = element.closest<HTMLElement>('[data-testid="score-row"]')!;
      const name = row.querySelector<HTMLElement>(":scope > span:not(.player-chat-bubble)")!;
      const score = row.querySelector<HTMLElement>(":scope > strong")!;
      const avatar = row.querySelector<HTMLElement>(".avatar-dot")!;
      const bubbleRect = element.getBoundingClientRect();
      const overlaps = (a: DOMRect, b: DOMRect) => a.left < b.right && a.right > b.left && a.top < b.bottom && a.bottom > b.top;
      return {
        nameVisible: name.getClientRects().length > 0,
        scoreVisible: score.getClientRects().length > 0,
        avatarVisible: avatar.getClientRects().length > 0,
        overlapsName: overlaps(bubbleRect, name.getBoundingClientRect()),
        overlapsScore: overlaps(bubbleRect, score.getBoundingClientRect()),
        overlapsAvatar: overlaps(bubbleRect, avatar.getBoundingClientRect()),
      };
    });
    expect(collision).toEqual({ nameVisible: true, scoreVisible: true, avatarVisible: true, overlapsName: false, overlapsScore: false, overlapsAvatar: false });
    await expect(bubble).toHaveCount(0, { timeout: 4_000 });

    await receiver.getByRole("tab", { name: "정답 제출" }).click();
    await receiver.locator(".chat-composer input").fill(`절대오답${suffix}`);
    await receiver.locator('.chat-composer button[type="submit"]').click();
    await expect(receiver.getByTestId("answer-feedback")).toContainText("틀렸습니다", { timeout: 10_000 });
    await expect(receiver.getByTestId("answer-feedback")).toHaveCount(0, { timeout: 4_000 });

    const actualDrawer = pages[0];
    await expect(actualDrawer.getByTestId("word-panel")).toHaveAttribute("data-role", "drawer");
    const answer = (await actualDrawer.getByTestId("drawer-prompt").textContent())?.trim();
    expect(answer).toBeTruthy();
    const answerInput = receiver.locator(".chat-composer input");
    await answerInput.fill(answer!);
    await expect(receiver.locator('.chat-composer button[type="submit"]')).toBeEnabled();
    await answerInput.press("Enter");
    await expect(receiver.getByTestId("answer-feedback")).toContainText("정답", { timeout: 10_000 });
    await expect(receiver.getByTestId("correct-reaction")).toBeVisible({ timeout: 10_000 });
  } finally {
    await Promise.all(contexts.map((context) => context.close().catch(() => undefined)));
    await cleanupTempUsers(config, session);
  }
});
