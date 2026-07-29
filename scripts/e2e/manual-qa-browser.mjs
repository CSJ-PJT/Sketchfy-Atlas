import { chromium } from "@playwright/test";
import { mkdir, writeFile } from "node:fs/promises";
import path from "node:path";
import { PROJECT_ROOT } from "./create-temp-users.mjs";

const MOBILE = { width: 390, height: 844 };

function assert(condition, message) {
  if (!condition) throw new Error(message);
}

async function login(page, baseUrl, user) {
  await page.goto(`${baseUrl}/login`, { waitUntil: "domcontentloaded" });
  await page.locator("#login-email").fill(user.email);
  await page.locator("#login-password").fill(user.password);
  await page.getByRole("button", { name: "로그인", exact: true }).click();
  await page.waitForURL(/\/sketchfy\/(lobby|profile)$/, { timeout: 15_000 });
}

async function draw(page) {
  const canvas = page.getByTestId("sketch-canvas");
  await canvas.evaluate((node) => node.scrollIntoView({ block: "center", inline: "center" }));
  await page.waitForTimeout(150);
  const box = await canvas.boundingBox();
  assert(box, "Practice canvas bounds unavailable");
  await page.mouse.move(box.x + box.width * .15, box.y + box.height * .25);
  await page.mouse.down();
  await page.mouse.move(box.x + box.width * .5, box.y + box.height * .55, { steps: 6 });
  await page.mouse.move(box.x + box.width * .8, box.y + box.height * .25, { steps: 6 });
  await page.mouse.up();
  await page.waitForTimeout(100);
  return canvas.evaluate((node) => {
    const context = node.getContext("2d");
    if (!context) return { painted: 0, width: node.width, height: node.height, clientWidth: node.clientWidth, clientHeight: node.clientHeight };
    const pixels = context.getImageData(0, 0, node.width, node.height).data;
    let painted = 0;
    for (let index = 3; index < pixels.length; index += 4) if (pixels[index] > 0) painted += 1;
    return { painted, width: node.width, height: node.height, clientWidth: node.clientWidth, clientHeight: node.clientHeight };
  });
}

export async function runManualQaBrowser(session) {
  const artifactDir = path.join(PROJECT_ROOT, "artifacts", "manual-qa-e2e", session.runId);
  await mkdir(artifactDir, { recursive: true });
  const report = { runId: session.runId, status: "RUNNING", steps: [], consoleErrors: [], pageErrors: [], badResponses: [] };
  const browser = await chromium.launch({ headless: true });
  const context = await browser.newContext({ viewport: MOBILE, locale: "ko-KR" });
  const page = await context.newPage();
  page.on("console", (message) => { if (message.type() === "error") report.consoleErrors.push(message.text()); });
  page.on("pageerror", (error) => report.pageErrors.push(error.message));
  page.on("response", (response) => {
    if ([400, 401, 403, 404, 500].includes(response.status())) report.badResponses.push(`${response.status()} ${response.url()}`);
  });
  const step = async (name, action) => {
    const entry = { name, status: "RUNNING" };
    report.steps.push(entry);
    try {
      await action();
      entry.status = "PASS";
    } catch (error) {
      entry.status = "FAIL";
      entry.error = error.message;
      throw error;
    }
  };
  const userA = session.users.find((user) => user.role === "a");
  const userB = session.users.find((user) => user.role === "b");

  try {
    await step("A 로그인", () => login(page, session.baseUrl, userA));
    await step("선택 필드 없이 프로필 저장", async () => {
      await page.goto(`${session.baseUrl}/profile`);
      const form = page.locator(".profile-form");
      await form.locator("input").nth(0).fill(userA.nickname);
      await form.locator("select").nth(0).selectOption("ko");
      await form.getByRole("button", { name: "저장", exact: true }).click();
      await page.waitForURL(/\/sketchfy\/lobby$/);
    });
    await step("프로필 상태 즉시 ready", async () => {
      const create = page.getByRole("button", { name: "방 만들기", exact: true }).first();
      await create.waitFor();
      assert(await create.isEnabled(), "Create room remained disabled after profile save");
      await page.reload();
      await page.getByTestId("lobby-page").waitFor();
      assert(await page.getByRole("button", { name: "방 만들기", exact: true }).first().isEnabled(), "Profile did not persist after reload");
    });
    await step("숫자 입력 01/02 복구", async () => {
      await page.getByRole("button", { name: "방 만들기", exact: true }).first().click();
      const field = page.getByTestId("create-room-modal").locator('input[inputmode="numeric"]').first();
      await field.fill("");
      assert(await field.inputValue() === "", "Empty numeric field was replaced");
      await field.fill("01");
      assert(await field.inputValue() === "1", "01 normalization failed");
      await field.fill("02");
      assert(await field.inputValue() === "2", "02 normalization failed");
      await page.getByTestId("create-room-modal").getByRole("button", { name: "닫기", exact: true }).click();
    });
    await step("인터랙티브 튜토리얼", async () => {
      await page.goto(`${session.baseUrl}/`);
      await page.locator(".recovery-howto button").first().click();
      const tutorial = page.getByRole("dialog");
      await tutorial.waitFor();
      await tutorial.locator("footer .btn-primary").click();
      await tutorial.locator(".tutorial-word-demo").waitFor();
      const canvasResult = await draw(page);
      assert(canvasResult.painted > 0, `Tutorial canvas did not draw: ${JSON.stringify(canvasResult)}`);
      await page.screenshot({ path: path.join(artifactDir, "tutorial-390x844.png") });
      await page.getByRole("dialog").getByRole("button", { name: "닫기", exact: true }).click();
    });
    await step("혼자 연습 기능", async () => {
      await page.goto(`${session.baseUrl}/practice`);
      await page.getByTestId("solo-practice").waitFor();
      await page.locator(".practice-word-card").waitFor({ timeout: 15_000 });
      const canvasResult = await draw(page);
      assert(canvasResult.painted > 0, `Solo practice pen failed: ${JSON.stringify(canvasResult)}`);
      const tools = page.locator(".canvas-toolbar button.icon-tool");
      await tools.nth(2).click();
      await tools.nth(0).click();
      const redrawn = await draw(page);
      assert(redrawn.painted > 0, "Solo practice pen did not recover after eraser selection");
      await tools.nth(3).click();
      await tools.nth(4).click();
      const cleared = await page.getByTestId("sketch-canvas").evaluate((node) => {
        const context = node.getContext("2d");
        if (!context) return -1;
        const pixels = context.getImageData(0, 0, node.width, node.height).data;
        let painted = 0;
        for (let index = 3; index < pixels.length; index += 4) if (pixels[index] > 0) painted += 1;
        return painted;
      });
      assert(cleared === 0, `Solo practice clear failed: ${cleared}`);
      await page.screenshot({ path: path.join(artifactDir, "solo-practice-390x844.png") });
    });
    await step("5개 언어 즉시 전환", async () => {
      const cases = [
        ["en", "English"],
        ["ja", "日本語"],
        ["zh-CN", "简体中文"],
        ["es", "Español"],
        ["ko", "한국어"],
      ];
      for (const [locale, label] of cases) {
        await page.locator(".language-selector-trigger").first().click();
        const languageDialog = page.getByRole("dialog");
        await languageDialog.getByRole("button", { name: label, exact: true }).click();
        await languageDialog.waitFor({ state: "detached" });
        assert(await page.locator("html").getAttribute("lang") === locale, `Document locale did not change to ${locale}`);
        await page.getByTestId("solo-practice").waitFor();
        await page.locator(".practice-word-card").waitFor();
      }
    });
    await step("로그아웃과 로컬 상태 정리", async () => {
      await page.goto(`${session.baseUrl}/profile`);
      await page.locator(".profile-logout").getByRole("button", { name: "로그아웃", exact: true }).click();
      await page.waitForURL(/\/sketchfy\/?$/);
      await page.locator(".sketchfy-badge").waitFor({ state: "detached" });
    });
    await step("B 계정 전환 시 A 상태 비노출", async () => {
      await login(page, session.baseUrl, userB);
      await page.goto(`${session.baseUrl}/profile`);
      await page.getByTestId("profile-page").waitFor();
      assert(!(await page.locator("body").textContent()).includes(userA.nickname), "Previous profile leaked into the next account");
    });
    assert(report.consoleErrors.length === 0, `Console errors: ${report.consoleErrors.length}`);
    assert(report.pageErrors.length === 0, `Page errors: ${report.pageErrors.length}`);
    assert(report.badResponses.length === 0, `Unexpected network errors: ${report.badResponses.length}`);
    report.status = "PASS";
    return report;
  } catch (error) {
    report.status = "FAIL";
    report.error = error.message;
    await page.screenshot({ path: path.join(artifactDir, "failure-390x844.png") }).catch(() => undefined);
    throw error;
  } finally {
    await writeFile(path.join(artifactDir, "report.json"), `${JSON.stringify(report, null, 2)}\n`, "utf8");
    await context.close().catch(() => undefined);
    await browser.close().catch(() => undefined);
  }
}
