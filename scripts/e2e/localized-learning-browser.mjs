import { chromium } from "@playwright/test";
import { mkdir, writeFile } from "node:fs/promises";
import path from "node:path";
import { PROJECT_ROOT, updateSession } from "./create-temp-users.mjs";

const MOBILE = { width: 390, height: 844 };
function assert(condition, message) {
  if (!condition) throw new Error(message);
}

async function resultDiagnostics(page, label) {
  return page.evaluate((stepLabel) => ({
    label: stepLabel,
    url: location.href,
    resultPage: Boolean(document.querySelector('[data-testid="result-page"]')),
    resultStatus: document.querySelector('[data-testid="result-page"]')?.getAttribute("data-result-status") ?? null,
    ranking: Boolean(document.querySelector('[data-testid="result-ranking"]')),
    loading: Boolean(document.querySelector('[data-testid="result-loading"]')),
    resultLifecycle: globalThis.__SKETCHFY_RESULT_TEST__ ?? null,
    canvasLifecycle: globalThis.__SKETCHFY_CANVAS_TEST__ ?? null,
  }), label);
}

async function waitForFinishedResult(page, roomId, label, report, artifactDir) {
  try {
    await page.waitForURL(new RegExp(`/result/${roomId}$`), { timeout: 30_000 });
    await page.getByTestId("result-page").waitFor({ state: "visible", timeout: 30_000 });
    await page.getByTestId("result-loading").waitFor({ state: "hidden", timeout: 30_000 });
    await page.getByTestId("result-ranking").waitFor({ state: "visible", timeout: 30_000 });
  } catch (error) {
    report.resultDiagnostics.push(await resultDiagnostics(page, label).catch(() => ({ label, unavailable: true })));
    await page.screenshot({ path: path.join(artifactDir, `${label}-result-timeout.png`), fullPage: true }).catch(() => undefined);
    throw error;
  }
}

async function login(page, baseUrl, user) {
  await page.goto(`${baseUrl}/login`);
  await page.locator("#login-email").fill(user.email);
  await page.locator("#login-password").fill(user.password);
  await page.getByRole("button", { name: "로그인", exact: true }).click();
  await page.waitForURL(/\/sketchfy\/lobby$/, { timeout: 15_000 });
}

async function ensureProfileThroughUi(page, baseUrl, user) {
  await page.goto(`${baseUrl}/profile`);
  await page.getByTestId("profile-page").waitFor();
  const form = page.locator(".profile-form");
  await form.locator("input").nth(0).fill(user.nickname);
  await form.locator("select").nth(0).selectOption(user.preferredLanguage);
  await form.getByRole("button", { name: "저장", exact: true }).click();
  await page.waitForURL(/\/sketchfy\/lobby$/, { timeout: 15_000 });
}

export async function runLocalizedLearningBrowser(session, admin) {
  const artifactDir = path.join(PROJECT_ROOT, "artifacts", "localized-learning-e2e", session.runId);
  await mkdir(artifactDir, { recursive: true });
  const report = { runId: session.runId, status: "RUNNING", steps: [], consoleErrors: [], pageErrors: [], badResponses: [], answerResponses: [], resultDiagnostics: [], joinDiagnostics: [] };
  const browser = await chromium.launch({ headless: true });
  const contextA = await browser.newContext({ viewport: MOBILE, locale: "ko-KR" });
  const contextB = await browser.newContext({ viewport: MOBILE, locale: "ko-KR" });
  const pageA = await contextA.newPage();
  const pageB = await contextB.newPage();
  for (const page of [pageA, pageB]) {
    page.on("console", (message) => { if (message.type() === "error") report.consoleErrors.push(message.text()); });
    page.on("pageerror", (error) => report.pageErrors.push(error.message));
    page.on("response", async (response) => {
      if ([400, 401, 403, 404, 500].includes(response.status())) report.badResponses.push(`${response.status()} ${response.url()}`);
      if (response.url().includes("/rpc/sketchfy_submit_guess")) report.answerResponses.push(await response.text().catch(() => ""));
    });
  }
  const step = async (name, action) => {
    const entry = { name, status: "RUNNING" };
    report.steps.push(entry);
    try { await action(); entry.status = "PASS"; }
    catch (error) { entry.status = "FAIL"; entry.error = error.message; throw error; }
  };
  const userA = session.users.find((user) => user.role === "a");
  const userB = session.users.find((user) => user.role === "b");
  const roomName = "한국어 초급 연습방";
  let roomId;
  let drawerPage;
  let guesserPage;

  try {
    await step("두 계정 로그인", async () => Promise.all([login(pageA, session.baseUrl, userA), login(pageB, session.baseUrl, userB)]));
    await step("한국어 학습 방 생성", async () => {
      await ensureProfileThroughUi(pageA, session.baseUrl, userA);
      await pageA.locator('[data-testid="lobby-page"][data-user-state="ready"]').waitFor();
      await pageA.locator(".mode-learning").getByRole("button").click();
      const modal = pageA.getByTestId("create-room-modal");
      await modal.waitFor();
      assert(await modal.locator("select").inputValue() === "korean_learning", "Learning mode was not selected");
      await modal.locator("input").first().fill(roomName);
      const numeric = modal.locator('input[inputmode="numeric"]');
      await numeric.nth(0).fill("2");
      await numeric.nth(1).fill("1");
      await numeric.nth(2).fill("60");
      await modal.getByRole("button", { name: "방 만들기", exact: true }).click();
      await pageA.waitForURL(/\/room\/[0-9a-f-]+$/);
      roomId = new URL(pageA.url()).pathname.split("/").at(-1);
      session.roomIds = [...new Set([...(session.roomIds ?? []), session.roomId, roomId].filter(Boolean))];
      await updateSession(session);
    });
    await step("두 번째 사용자 입장·준비", async () => {
      await ensureProfileThroughUi(pageB, session.baseUrl, userB);
      await pageB.getByRole("button", { name: "새로고침", exact: true }).click();
      const card = pageB.locator(`[data-room-name="${roomName}"]`);
      await card.waitFor();
      await card.getByRole("button", { name: "입장", exact: true }).click();
      try {
        await pageB.getByTestId("waiting-room").waitFor();
      } catch (error) {
        report.joinDiagnostics.push(await pageB.evaluate(() => ({
          url: location.href,
          waitingRoom: Boolean(document.querySelector('[data-testid="waiting-room"]')),
          lobby: Boolean(document.querySelector('[data-testid="lobby-page"]')),
          roomError: document.querySelector(".error")?.textContent ?? null,
        })).catch(() => ({ unavailable: true })));
        await pageB.screenshot({ path: path.join(artifactDir, "learning-join-timeout.png"), fullPage: true }).catch(() => undefined);
        throw error;
      }
      const { error } = await admin.from("sketchfy_rooms").update({ is_test: true }).eq("id", roomId);
      if (error) throw error;
      await pageB.getByRole("button", { name: "준비", exact: true }).click();
      await pageA.locator(`[data-player-name="${userB.nickname}"][data-ready="true"]`).waitFor();
    });
    await step("2인 학습 게임 시작", async () => {
      const start = pageA.getByRole("button", { name: "게임 시작", exact: true });
      await start.waitFor();
      await start.click();
      await Promise.all([pageA.getByTestId("live-game").waitFor(), pageB.getByTestId("live-game").waitFor()]);
    });
    await step("QA 제시어 고추 고정", async () => {
      const [{ data: rounds, error: roundError }, { data: words, error: wordError }] = await Promise.all([
        admin.from("sketchfy_rounds").select("id").eq("room_id", roomId).order("round_no", { ascending: false }).limit(1),
        admin.from("sketchfy_words").select("id").eq("word_ko", "고추").limit(1),
      ]);
      if (roundError || wordError || !rounds?.[0] || !words?.[0]) throw new Error("Could not locate test round or 고추");
      const { error } = await admin.from("sketchfy_rounds").update({ word_id: words[0].id }).eq("id", rounds[0].id);
      if (error) throw error;
      await Promise.all([pageA.reload(), pageB.reload()]);
      await Promise.all([pageA.getByTestId("live-game").waitFor(), pageB.getByTestId("live-game").waitFor()]);
    });
    await step("Drawer/Guesser 권한 분리", async () => {
      drawerPage = await pageA.getByTestId("word-panel").getAttribute("data-role") === "drawer" ? pageA : pageB;
      guesserPage = drawerPage === pageA ? pageB : pageA;
      await drawerPage.getByTestId("word-panel").getByText("고추", { exact: true }).waitFor();
      assert(!(await guesserPage.getByTestId("word-panel").textContent()).includes("고추"), "Guesser saw Korean answer");
    });
    await step("일본어 UI와 길이 힌트", async () => {
      await guesserPage.locator(".language-selector-trigger").first().click();
      await guesserPage.getByRole("dialog").getByRole("button", { name: "日本語", exact: true }).click();
      const hint = guesserPage.getByTestId("localized-learning-hint");
      await hint.waitFor();
      await guesserPage.waitForFunction(() => document.querySelector('[data-testid="translation-mask"]')?.textContent === "○○○○○");
      assert(await hint.getByTestId("korean-mask").textContent() === "○○", "Korean 2-syllable mask mismatch");
      assert(await hint.getByTestId("translation-mask").textContent() === "○○○○○", "Japanese 5-character mask mismatch");
      await guesserPage.screenshot({ path: path.join(artifactDir, "japanese-hint-390x844.png") });
    });
    await step("일본어 reading 정답 수용", async () => {
      await guesserPage.locator(".game-chat input").fill("とうがらし");
      await guesserPage.locator(".game-chat form").getByRole("button").click();
      await Promise.all([
        waitForFinishedResult(pageA, roomId, "learning-a", report, artifactDir),
        waitForFinishedResult(pageB, roomId, "learning-b", report, artifactDir),
      ]);
      assert(report.answerResponses.every((body) => !body.includes("고추")), "Korean answer leaked in RPC response");
    });
    await step("라운드 종료 다국어 학습 카드", async () => {
      const summary = guesserPage.getByTestId("localized-learning-summary");
      await summary.waitFor();
      const text = await summary.textContent();
      assert(text.includes("고추") && text.includes("唐辛子") && text.includes("とうがらし") && text.includes("gochu"), `Localized learning summary is incomplete: ${text.slice(0, 300)}`);
      await guesserPage.screenshot({ path: path.join(artifactDir, "japanese-result-390x844.png") });
    });
    await step("결과 Deep Link 복구", async () => {
      await guesserPage.goto(`${session.baseUrl}/result/${roomId}`);
      await waitForFinishedResult(guesserPage, roomId, "learning-deep-link", report, artifactDir);
      await guesserPage.getByTestId("localized-learning-summary").waitFor();
    });
    await step("한국어 도전 방 생성", async () => {
      await Promise.all([
        pageA.goto(`${session.baseUrl}/lobby`),
        pageB.goto(`${session.baseUrl}/lobby`),
      ]);
      await Promise.all([
        pageA.locator('[data-testid="lobby-page"][data-user-state="ready"]').waitFor(),
        pageB.locator('[data-testid="lobby-page"][data-user-state="ready"]').waitFor(),
      ]);
      const challengeName = "한국어 도전 그림방";
      await pageA.locator(".mode-challenge").getByRole("button").click();
      const modal = pageA.getByTestId("create-room-modal");
      await modal.waitFor();
      assert(await modal.locator("select").inputValue() === "korean_challenge", "Challenge mode was not selected");
      await modal.locator("input").first().fill(challengeName);
      const numeric = modal.locator('input[inputmode="numeric"]');
      await numeric.nth(0).fill("2");
      await numeric.nth(1).fill("1");
      await numeric.nth(2).fill("60");
      await modal.getByRole("button", { name: "방 만들기", exact: true }).click();
      await pageA.waitForURL(/\/room\/[0-9a-f-]+$/);
      roomId = new URL(pageA.url()).pathname.split("/").at(-1);
      session.roomIds = [...new Set([...(session.roomIds ?? []), roomId].filter(Boolean))];
      await updateSession(session);

      await pageB.locator(".public-room-section .btn-ghost").click();
      const card = pageB.locator(`[data-room-name="${challengeName}"]`);
      await card.waitFor();
      await card.locator("button").click();
      await pageB.getByTestId("waiting-room").waitFor();
      const { error } = await admin.from("sketchfy_rooms").update({ is_test: true }).eq("id", roomId);
      if (error) throw error;
      await pageB.locator(".waiting-actions .btn-primary").click();
      await pageA.locator(`[data-player-name="${userB.nickname}"][data-ready="true"]`).waitFor();
      await pageA.locator(".waiting-actions .btn-primary").click();
      await Promise.all([pageA.getByTestId("live-game").waitFor(), pageB.getByTestId("live-game").waitFor()]);
    });
    await step("한국어 도전 최소 힌트와 정답 정책", async () => {
      const [{ data: rounds, error: roundError }, { data: words, error: wordError }] = await Promise.all([
        admin.from("sketchfy_rounds").select("id").eq("room_id", roomId).order("round_no", { ascending: false }).limit(1),
        admin.from("sketchfy_words").select("id").eq("word_ko", "고추").limit(1),
      ]);
      if (roundError || wordError || !rounds?.[0] || !words?.[0]) throw new Error("Could not locate challenge round or 고추");
      const { error } = await admin.from("sketchfy_rounds").update({ word_id: words[0].id }).eq("id", rounds[0].id);
      if (error) throw error;
      await Promise.all([pageA.reload(), pageB.reload()]);
      await Promise.all([pageA.getByTestId("live-game").waitFor(), pageB.getByTestId("live-game").waitFor()]);

      drawerPage = await pageA.getByTestId("word-panel").getAttribute("data-role") === "drawer" ? pageA : pageB;
      guesserPage = drawerPage === pageA ? pageB : pageA;
      await drawerPage.getByTestId("word-panel").getByText("고추", { exact: true }).waitFor();
      assert(!(await guesserPage.getByTestId("word-panel").textContent()).includes("고추"), "Challenge guesser saw Korean answer");
      if (await guesserPage.locator("html").getAttribute("lang") !== "ja") {
        await guesserPage.locator(".language-selector-trigger").first().click();
        const dialog = guesserPage.getByRole("dialog");
        await dialog.locator('button[lang="ja"]').click();
        await dialog.waitFor({ state: "detached" });
      }
      const hint = guesserPage.getByTestId("localized-learning-hint");
      await hint.waitFor();
      const hintText = await hint.textContent();
      assert(!hintText.includes("gochu") && await hint.locator("blockquote").count() === 0, "Challenge exposed rich learning hints");

      await guesserPage.locator(".game-chat input").fill("とうがらし");
      await guesserPage.locator(".game-chat form").getByRole("button").click();
      await Promise.all([
        waitForFinishedResult(pageA, roomId, "challenge-a", report, artifactDir),
        waitForFinishedResult(pageB, roomId, "challenge-b", report, artifactDir),
      ]);
      await guesserPage.screenshot({ path: path.join(artifactDir, "japanese-challenge-result-390x844.png") });
    });
    assert(report.consoleErrors.length === 0, `Console errors: ${report.consoleErrors.length}`);
    assert(report.pageErrors.length === 0, `Page errors: ${report.pageErrors.length}`);
    assert(report.badResponses.length === 0, `Unexpected network responses: ${report.badResponses.length}`);
    report.status = "PASS";
    return report;
  } catch (error) {
    report.status = "FAIL";
    report.error = error.message;
    throw error;
  } finally {
    await writeFile(path.join(artifactDir, "report.json"), `${JSON.stringify(report, null, 2)}\n`, "utf8");
    await contextA.close().catch(() => undefined);
    await contextB.close().catch(() => undefined);
    await browser.close().catch(() => undefined);
  }
}
