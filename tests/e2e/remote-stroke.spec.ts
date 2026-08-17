import { expect, test, type Page } from "@playwright/test";
import { randomBytes } from "node:crypto";
import { writeFile } from "node:fs/promises";
import { createTempUsers, readAdminConfig } from "../../scripts/e2e/create-temp-users.mjs";
import { cleanupTempUsers } from "../../scripts/e2e/cleanup-temp-users.mjs";

test.describe.configure({ mode: "serial" });

type User = { email: string; password: string; nickname: string; preferredLanguage: string };

async function login(page: Page, baseUrl: string, user: User) {
  await page.goto(`${baseUrl}/login`);
  const form = page.locator("form").filter({ has: page.locator('input[type="email"], input[autocomplete="email"], input[name="email"]') }).first();
  const email = form.locator('input[type="email"], input[autocomplete="email"], input[name="email"]').first();
  const password = form.locator('input[type="password"], input[autocomplete="current-password"], input[name="password"]').first();
  const submit = form.locator('button[type="submit"], input[type="submit"]').first();
  await expect(form).toBeVisible({ timeout: 10_000 });
  await expect(email).toBeEditable({ timeout: 10_000 });
  await expect(password).toBeEditable({ timeout: 10_000 });
  await expect(submit).toBeEnabled({ timeout: 10_000 });
  await email.fill(user.email);
  await password.fill(user.password);
  await submit.click();
  await page.waitForURL(/\/sketchfy\/(lobby|profile)$/, { timeout: 20_000 });
}

async function profile(page: Page, baseUrl: string, user: User) {
  await page.goto(`${baseUrl}/profile`);
  const form = page.locator(".profile-form").first();
  await expect(form).toBeVisible({ timeout: 10_000 });
  await form.locator('input[name="nickname"], input').first().fill(user.nickname);
  await form.locator('select[name="preferred_language"], select').first().selectOption(user.preferredLanguage);
  await form.locator('button[type="submit"], input[type="submit"]').first().click();
  await page.waitForURL(/\/sketchfy\/lobby$/, { timeout: 20_000 });
}

async function diagnostics(page: Page) {
  return page.evaluate(() => (globalThis as typeof globalThis & { __SKETCHFY_CANVAS_TEST__?: Record<string, unknown> }).__SKETCHFY_CANVAS_TEST__ ?? {});
}

async function stats(page: Page, y: number) {
  return page.getByTestId("sketch-canvas").evaluate((canvas, row) => {
    const context = canvas.getContext("2d");
    if (!context) throw new Error("2D context unavailable");
    const pixels = context.getImageData(0, 0, canvas.width, canvas.height).data;
    const x1 = Math.floor(canvas.width * 0.1), x2 = Math.ceil(canvas.width * 0.48);
    const y1 = Math.floor(canvas.height * (row - 0.05)), y2 = Math.ceil(canvas.height * (row + 0.05));
    let nonBackground = 0;
    let red = 0;
    for (let py = y1; py < y2; py += 1) for (let px = x1; px < x2; px += 1) {
      const index = (py * canvas.width + px) * 4;
      const distance = Math.abs(255 - pixels[index]) + Math.abs(255 - pixels[index + 1]) + Math.abs(255 - pixels[index + 2]);
      if (pixels[index + 3] > 0 && distance > 48) nonBackground += 1;
      if (pixels[index] > pixels[index + 1] + 60 && pixels[index] > pixels[index + 2] + 60) red += 1;
    }
    return { nonBackground, red, cssWidth: canvas.clientWidth, cssHeight: canvas.clientHeight, bufferWidth: canvas.width, bufferHeight: canvas.height };
  }, y);
}

async function draw(page: Page, y: number) {
  const box = await page.getByTestId("sketch-canvas").boundingBox();
  if (!box) throw new Error("Canvas missing");
  await page.mouse.move(box.x + box.width * 0.15, box.y + box.height * y);
  await page.mouse.down();
  for (const x of [0.22, 0.29, 0.36, 0.42]) await page.mouse.move(box.x + box.width * x, box.y + box.height * y);
  await page.mouse.up();
}

async function drawSquare(page: Page) {
  const box = await page.getByTestId("sketch-canvas").boundingBox();
  if (!box) throw new Error("Canvas missing");
  const viewport = { x: box.x, y: box.y, width: box.width, height: box.height };
  const side = Math.min(viewport.width, viewport.height) * 0.3;
  const left = viewport.x + viewport.width * 0.2;
  const top = viewport.y + viewport.height * 0.2;
  await page.mouse.move(left, top);
  await page.mouse.down();
  for (const [x, y] of [[left + side, top], [left + side, top + side], [left, top + side], [left, top]]) {
    await page.mouse.move(x, y, { steps: 5 });
  }
  await page.mouse.up();
}

async function inkBounds(page: Page) {
  return page.getByTestId("sketch-canvas").evaluate((canvas) => {
    const context = canvas.getContext("2d");
    if (!context) throw new Error("2D context unavailable");
    const pixels = context.getImageData(0, 0, canvas.width, canvas.height).data;
    let minX = canvas.width, minY = canvas.height, maxX = -1, maxY = -1;
    for (let y = 0; y < canvas.height; y += 1) for (let x = 0; x < canvas.width; x += 1) {
      const index = (y * canvas.width + x) * 4;
      if (pixels[index + 3] === 0) continue;
      minX = Math.min(minX, x); minY = Math.min(minY, y); maxX = Math.max(maxX, x); maxY = Math.max(maxY, y);
    }
    return { width: Math.max(0, maxX - minX + 1), height: Math.max(0, maxY - minY + 1) };
  });
}

async function expectPixelIncrease(page: Page, y: number, baseline: number, field: "nonBackground" | "red" = "nonBackground") {
  await expect.poll(async () => (await stats(page, y))[field], { timeout: 12_000 }).toBeGreaterThan(baseline + (field === "red" ? 10 : 20));
}

async function remoteEndCount(page: Page) {
  const state = await diagnostics(page);
  return Array.isArray(state.canvasEvents) ? state.canvasEvents.filter((event) => event === "stroke_end").length : 0;
}

async function expectRemoteStrokeEnd(page: Page, previous: number) {
  await expect.poll(() => remoteEndCount(page), { timeout: 12_000 }).toBeGreaterThan(previous);
}

async function ready(page: Page) {
  await expect(page.getByTestId("live-game")).toBeVisible({ timeout: 20_000 });
  await expect(page.getByTestId("sketch-canvas")).toBeVisible({ timeout: 20_000 });
  await expect.poll(() => diagnostics(page), { timeout: 15_000 }).toMatchObject({ channelStatus: "SUBSCRIBED", canvasReady: true });
  await expect.poll(async () => {
    const state = await diagnostics(page);
    return state.canvasInitializedRoundId === state.roundId;
  }, { timeout: 15_000 }).toBe(true);
  const dimensions = await stats(page, 0.2);
  expect(dimensions.cssWidth).toBeGreaterThan(0); expect(dimensions.cssHeight).toBeGreaterThan(0);
  expect(dimensions.cssWidth).toBeGreaterThan(200);
  expect(dimensions.bufferWidth).toBeGreaterThan(0); expect(dimensions.bufferHeight).toBeGreaterThan(0);
}

async function expectHudHitTargets(page: Page) {
  const language = page.locator('[data-testid="language-selector"], button[aria-label*="언어"], button[aria-label*="Language"]').first();
  const leave = page.locator('.game-leave').first();
  const timer = page.locator('.game-hud .timer').first();
  await expect(language).toBeVisible(); await expect(leave).toBeVisible(); await expect(timer).toBeVisible();
  const [languageBox, leaveBox, timerBox] = await Promise.all([language.boundingBox(), leave.boundingBox(), timer.boundingBox()]);
  if (!languageBox || !leaveBox || !timerBox) throw new Error("HUD bounding box unavailable");
  for (const box of [languageBox, leaveBox]) { expect(box.width).toBeGreaterThanOrEqual(44); expect(box.height).toBeGreaterThanOrEqual(44); }
  const overlaps = (a: typeof languageBox, b: typeof languageBox) => a.x < b.x + b.width && a.x + a.width > b.x && a.y < b.y + b.height && a.y + a.height > b.y;
  expect(overlaps(languageBox, leaveBox)).toBe(false); expect(overlaps(timerBox, leaveBox)).toBe(false);
  const hit = await page.evaluate(({ x, y }) => document.elementFromPoint(x, y)?.closest('button')?.className ?? "", { x: languageBox.x + languageBox.width / 2, y: languageBox.y + languageBox.height / 2 });
  expect(String(hit)).not.toContain("game-leave");
}

test("remote stroke final transport @remote-stroke", async ({ browser, baseURL }, testInfo) => {
  const config = await readAdminConfig({ removeAfterRead: false });
  const { admin, session } = await createTempUsers(config, undefined, { persistSession: false });
  const suffix = randomBytes(3).toString("hex");
  const [a, b] = session.users as User[];
  a.nickname = `Drawer${suffix}`;
  b.nickname = `Guesser${suffix}`;
  const options = { viewport: testInfo.project.use.viewport as { width: number; height: number }, locale: "ko-KR", timezoneId: "Asia/Seoul" };
  const contextA = await browser.newContext({ ...options, viewport: { width: 430, height: 932 } });
  const contextB = await browser.newContext(options);
  const pageA = await contextA.newPage(); const pageB = await contextB.newPage();
  const completedSteps: string[] = [];
  let cleanupCompleted = false;
  try {
    await Promise.all([login(pageA, baseURL!, a), login(pageB, baseURL!, b)]);
    await Promise.all([profile(pageA, baseURL!, a), profile(pageB, baseURL!, b)]);

    await pageA.locator('[data-testid="lobby-page"] .lobby-actions button').first().click();
    const modal = pageA.getByTestId("create-room-modal"); await expect(modal).toBeVisible();
    await modal.locator("input").first().fill(`Remote ${suffix}`);
    const numeric = modal.locator('input[inputmode="numeric"]');
    await numeric.nth(0).fill("2"); await numeric.nth(1).fill("1"); await numeric.nth(2).fill("180");
    await modal.locator('button[type="submit"]').click();
    await pageA.waitForURL(/\/room\//, { timeout: 20_000 });
    const roomId = new URL(pageA.url()).pathname.split("/").at(-1)!;
    session.roomIds = [roomId];

    await pageB.locator(".public-room-section .section-heading button").click();
    const card = pageB.locator(`[data-room-name="Remote ${suffix}"]`); await expect(card).toBeVisible({ timeout: 15_000 });
    await card.locator('button[type="button"]').click();
    await expect(pageB.getByTestId("waiting-room")).toBeVisible({ timeout: 15_000 });
    await admin.from("sketchfy_rooms").update({ is_test: true }).eq("id", roomId);
    await pageB.locator(".waiting-actions button").last().click();
    await expect(pageA.locator(`[data-player-name="${b.nickname}"][data-ready="true"]`)).toBeVisible({ timeout: 15_000 });
    await pageA.locator(".waiting-actions button").last().click();
    await Promise.all([ready(pageA), ready(pageB)]);
    await expectHudHitTargets(pageA);
    await expectHudHitTargets(pageB);

    const drawer = await pageA.getByTestId("word-panel").getAttribute("data-role") === "drawer" ? pageA : pageB;
    const guesser = drawer === pageA ? pageB : pageA;
    await test.step("S6 iPhone receiver preserves drawing aspect ratio", async () => {
      await drawer.locator(".canvas-toolbar button").last().click();
      await expect.poll(async () => (await inkBounds(guesser)).width, { timeout: 12_000 }).toBe(0);
      const ends = await remoteEndCount(guesser);
      await drawSquare(drawer);
      await expectRemoteStrokeEnd(guesser, ends);
      const receiver = await inkBounds(guesser);
      expect(receiver.width).toBeGreaterThan(40);
      expect(receiver.height).toBeGreaterThan(40);
      expect(receiver.width / receiver.height).toBeGreaterThan(0.85);
      expect(receiver.width / receiver.height).toBeLessThan(1.15);
      completedSteps.push("S6");
    });
    if (process.env.REMOTE_STROKE_ASPECT_ONLY === "1") return;
    await test.step("S1 basic black stroke", async () => {
      const senderBefore = await stats(drawer, 0.2); const receiverBefore = await stats(guesser, 0.2); const ends = await remoteEndCount(guesser);
      await draw(drawer, 0.2);
      await expectPixelIncrease(drawer, 0.2, senderBefore.nonBackground);
      await expectPixelIncrease(guesser, 0.2, receiverBefore.nonBackground);
      await expectRemoteStrokeEnd(guesser, ends);
      expect((await stats(drawer, 0.2)).nonBackground).toBeGreaterThan(senderBefore.nonBackground + 20);
      const receiverAfter = await stats(guesser, 0.2);
      if (receiverAfter.nonBackground <= receiverBefore.nonBackground + 20) {
        throw new Error(`Receiver stroke vanished; events=${JSON.stringify((await diagnostics(guesser)).canvasEvents ?? [])}`);
      }
      completedSteps.push("S1");
    });
    await test.step("S2 canvas size and persistence", async () => {
      await pageA.evaluate(() => new Promise<void>((resolve) => requestAnimationFrame(() => requestAnimationFrame(() => resolve()))));
      const sender = await stats(drawer, 0.2), receiver = await stats(guesser, 0.2);
      expect(sender.cssWidth).toBeGreaterThan(0); expect(sender.bufferHeight).toBeGreaterThan(0);
      expect(receiver.cssWidth).toBeGreaterThan(0); expect(receiver.bufferHeight).toBeGreaterThan(0);
      expect(receiver.nonBackground).toBeGreaterThan(20);
      expect(await pageA.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
      expect(await pageB.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
      completedSteps.push("S2");
    });
    await test.step("S3 immediate after subscribed", async () => {
      const before = await stats(guesser, 0.32); const ends = await remoteEndCount(guesser); await draw(drawer, 0.32);
      await expectPixelIncrease(guesser, 0.32, before.nonBackground);
      await expectRemoteStrokeEnd(guesser, ends);
      expect((await stats(guesser, 0.32)).nonBackground).toBeGreaterThan(before.nonBackground + 20);
      completedSteps.push("S3");
    });
    await test.step("S4 second red stroke", async () => {
      await drawer.locator('.color-swatch[data-color="#ef4444"]').click();
      const before = await stats(guesser, 0.48); const ends = await remoteEndCount(guesser); await draw(drawer, 0.48);
      await expectPixelIncrease(guesser, 0.48, before.red, "red");
      await expectRemoteStrokeEnd(guesser, ends);
      const current = await stats(guesser, 0.48);
      expect(current.nonBackground).toBeGreaterThan(before.nonBackground + 20); expect(current.red).toBeGreaterThan(10);
      completedSteps.push("S4");
    });
    await test.step("S5 rerender keeps transport", async () => {
      const initial = await diagnostics(drawer); const range = drawer.locator('.canvas-toolbar input[type="range"]');
      await range.fill("12"); await expect(drawer.getByTestId("live-game")).toBeVisible();
      expect((await diagnostics(drawer)).channelStatus).toBe(initial.channelStatus);
      const before = await stats(guesser, 0.65); const ends = await remoteEndCount(guesser); await draw(drawer, 0.65);
      await expectPixelIncrease(guesser, 0.65, before.nonBackground);
      await expectRemoteStrokeEnd(guesser, ends);
      const receiverAfter = await stats(guesser, 0.65);
      if (receiverAfter.nonBackground <= before.nonBackground + 20) {
        throw new Error(`Receiver rerender stroke vanished; events=${JSON.stringify((await diagnostics(guesser)).canvasEvents ?? [])}`);
      }
      completedSteps.push("S5");
    });
    await test.step("U1 remote undo remains removed after resize", async () => {
      const undoRow = 0.55;
      await drawer.getByRole("button", { name: /clear|전체 지우기/i }).click();
      await expect.poll(async () => (await stats(guesser, undoRow)).nonBackground, { timeout: 12_000 }).toBe(0);
      const before = await stats(guesser, undoRow);
      await draw(drawer, undoRow);
      await expectPixelIncrease(guesser, undoRow, before.nonBackground);
      const drawn = await stats(guesser, undoRow);
      expect(drawn.nonBackground).toBeGreaterThan(before.nonBackground + 20);

      await drawer.getByRole("button", { name: /undo|실행 취소/i }).click();
      await expect.poll(async () => (await stats(guesser, undoRow)).nonBackground, { timeout: 12_000 })
        .toBeLessThan(drawn.nonBackground - 20);

      const size = drawer.viewportSize();
      if (size) {
        await drawer.setViewportSize({ width: size.width, height: Math.max(600, size.height - 80) });
        await expect.poll(async () => (await stats(guesser, undoRow)).nonBackground, { timeout: 12_000 })
          .toBeLessThan(drawn.nonBackground - 20);
        await drawer.setViewportSize(size);
      }
      completedSteps.push("U1");
    });
  } finally {
    await contextA.close().catch(() => undefined); await contextB.close().catch(() => undefined);
    try {
      await cleanupTempUsers(config, session);
      cleanupCompleted = true;
    } finally {
      if (process.env.REMOTE_STROKE_TEST_STATUS_PATH) {
        await writeFile(process.env.REMOTE_STROKE_TEST_STATUS_PATH, `${JSON.stringify({ completedSteps, cleanupCompleted })}\n`, "utf8");
      }
    }
  }
});
