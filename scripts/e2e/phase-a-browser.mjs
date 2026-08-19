import { chromium } from "@playwright/test";
import { mkdir, writeFile } from "node:fs/promises";
import path from "node:path";
import { PROJECT_ROOT, updateSession } from "./create-temp-users.mjs";

const MOBILE = { width: 390, height: 844 };
const MOBILE_LARGE = { width: 412, height: 915 };
const TABLET = { width: 768, height: 1024 };
const DESKTOP = { width: 1440, height: 900 };

function redact(value, session) {
  let text = String(value ?? "");
  for (const user of session.users ?? []) {
    for (const secret of [user.email, user.password, user.id]) {
      if (secret) text = text.split(secret).join("[REDACTED]");
    }
  }
  if (session.publishableKey) text = text.split(session.publishableKey).join("[PUBLISHABLE_KEY]");
  return text;
}

function assert(condition, message) {
  if (!condition) throw new Error(message);
}

function displayedScore(value) {
  const matches = String(value ?? "").replaceAll(",", "").match(/\d+/g);
  return matches?.length ? Number(matches[matches.length - 1]) : 0;
}

async function canvasStats(page) {
  return page.getByTestId("sketch-canvas").evaluate((canvas) => {
    const context = canvas.getContext("2d");
    if (!context) return { painted: 0, red: 0 };
    const pixels = context.getImageData(0, 0, canvas.width, canvas.height).data;
    let painted = 0;
    let red = 0;
    for (let index = 0; index < pixels.length; index += 4) {
      if (pixels[index + 3] > 0) {
        painted += 1;
        if (pixels[index] > 180 && pixels[index + 1] < 120 && pixels[index + 2] < 120) red += 1;
      }
    }
    return { painted, red };
  });
}

async function waitForCanvas(page, predicate, message, timeout = 10_000) {
  const started = Date.now();
  let latest = await canvasStats(page);
  while (Date.now() - started < timeout) {
    latest = await canvasStats(page);
    if (predicate(latest)) return latest;
    await page.waitForTimeout(100);
  }
  throw new Error(`${message}; painted=${latest.painted}, red=${latest.red}`);
}

async function drawStroke(page, normalizedPoints) {
  const box = await page.getByTestId("sketch-canvas").boundingBox();
  assert(box, "Canvas bounds unavailable");
  const points = normalizedPoints.map(([x, y]) => ({
    x: box.x + box.width * x,
    y: box.y + box.height * y,
  }));
  await page.mouse.move(points[0].x, points[0].y);
  await page.mouse.down();
  for (const point of points.slice(1)) {
    await page.mouse.move(point.x, point.y, { steps: 4 });
  }
  await page.mouse.up();
}

async function activateAnswerTab(page) {
  const answerTab = page.locator(".game-chat [role='tab']").nth(1);
  await answerTab.waitFor({ timeout: 10_000 });
  if ((await answerTab.getAttribute("aria-selected")) !== "true") await answerTab.click();
}

function watchPage(page, label, diagnostics) {
  diagnostics[label] = { consoleErrors: [], pageErrors: [], failedRequests: [], badResponses: [], badResponseDetails: [], expectedBlockedResponses: [], websocketCount: 0 };
  const target = diagnostics[label];
  page.on("console", (message) => {
    if (message.type() === "error") target.consoleErrors.push(message.text());
  });
  page.on("pageerror", (error) => target.pageErrors.push(error.message));
  page.on("requestfailed", (request) => {
    if (/\/sketchfy\/audio\/(?:opening|game-[1-7])\.mp3$/.test(request.url()) && /ERR_ABORTED/i.test(request.failure()?.errorText ?? "")) {
      return;
    }
    if (request.method() === "GET" && /\/rest\/v1\/sketchfy_messages\?/.test(request.url()) && /ERR_ABORTED/i.test(request.failure()?.errorText ?? "")) {
      return;
    }
    target.failedRequests.push(`${request.method()} ${request.url()} ${request.failure()?.errorText ?? "FAILED"}`);
  });
  page.on("response", async (response) => {
    if (
      [400, 401, 403, 404].includes(response.status()) &&
      /\/rpc\/sketchfy_(get_learning_progress|save_vocabulary|mark_word_difficulty)$/.test(response.url())
    ) {
      target.expectedBlockedResponses.push(`${response.status()} ${response.request().method()} ${response.url()}`);
      return;
    }
    if ([400, 401, 403, 404, 500].includes(response.status())) {
      target.badResponses.push(`${response.status()} ${response.request().method()} ${response.url()}`);
      const body = await response.text().catch(() => "");
      target.badResponseDetails.push(`${response.status()} ${response.request().method()} ${response.url()} ${body.slice(0, 500)}`);
    }
  });
  page.on("websocket", () => {
    target.websocketCount += 1;
  });
}

async function blockedRpcProbe(page, session, rpc, body) {
  return page.evaluate(async ({ supabaseUrl, publishableKey, rpcName, payload }) => {
    let accessToken = "";
    for (let index = 0; index < globalThis.localStorage.length; index += 1) {
      const key = globalThis.localStorage.key(index);
      if (!key?.startsWith("sb-") || !key.endsWith("-auth-token")) continue;
      const raw = globalThis.localStorage.getItem(key);
      if (!raw) continue;
      try {
        const parsed = JSON.parse(raw);
        accessToken = parsed.access_token ?? parsed.currentSession?.access_token ?? "";
      } catch {
        // Ignore unrelated local storage values.
      }
    }
    if (!accessToken) return { status: 0, body: "NO_USER_SESSION" };
    const response = await fetch(`${supabaseUrl}/rest/v1/rpc/${rpcName}`, {
      method: "POST",
      headers: {
        apikey: publishableKey,
        authorization: `Bearer ${accessToken}`,
        "content-type": "application/json",
      },
      body: JSON.stringify(payload),
    });
    return { status: response.status, body: (await response.text()).slice(0, 300) };
  }, {
    supabaseUrl: session.supabaseUrl,
    publishableKey: session.publishableKey,
    rpcName: rpc,
    payload: body,
  });
}

async function screenshot(page, artifactDir, filename, viewport) {
  await page.setViewportSize(viewport);
  await page.evaluate(() => globalThis.scrollTo(0, 0));
  await page.screenshot({ path: path.join(artifactDir, filename), fullPage: false });
}

async function login(page, baseUrl, user) {
  await page.goto(`${baseUrl}/login`, { waitUntil: "domcontentloaded" });
  await page.locator("#login-email").fill(user.email);
  await page.locator("#login-password").fill(user.password);
  await page.getByRole("button", { name: "로그인", exact: true }).click();
  await page.waitForURL(/\/sketchfy\/(lobby|profile)$/, { timeout: 15_000 });
}

async function createProfileThroughUi(page, baseUrl, user, artifactDir, filename) {
  await page.goto(`${baseUrl}/profile`, { waitUntil: "domcontentloaded" });
  await page.getByTestId("profile-page").waitFor();
  const form = page.locator(".profile-form");
  await form.locator("input").nth(0).fill(user.nickname);
  await form.locator("select").nth(0).selectOption(user.preferredLanguage);
  await screenshot(page, artifactDir, filename, MOBILE);
  await form.getByRole("button", { name: "저장", exact: true }).click();
  await page.waitForURL(/\/sketchfy\/lobby$/, { timeout: 15_000 });
  await page.getByTestId("lobby-page").waitFor();
  assert(await page.getByRole("button", { name: "방 만들기", exact: true }).first().isEnabled(), "Profile state did not become ready immediately");
}

export async function runPhaseABrowser(session, { onRoomJoined } = {}) {
  const artifactDir = path.join(PROJECT_ROOT, "artifacts", `${session.phase}-e2e`, session.runId);
  await mkdir(artifactDir, { recursive: true });
  session.artifactDir = path.relative(PROJECT_ROOT, artifactDir);
  await updateSession(session);

  const report = {
    runId: session.runId,
    phase: session.phase,
    startedAt: new Date().toISOString(),
    steps: [],
    screenshots: [],
    diagnostics: {},
    realtime: { aWebsockets: 0, bWebsockets: 0, presenceObserved: false },
    canvas: {},
  };
  const step = async (number, name, action) => {
    const entry = { number, name, status: "RUNNING" };
    report.steps.push(entry);
    try {
      await action();
      entry.status = "PASS";
    } catch (error) {
      entry.status = "FAIL";
      entry.error = redact(error.message, session);
      throw error;
    }
  };
  const snap = async (page, filename, viewport = MOBILE) => {
    await screenshot(page, artifactDir, filename, viewport);
    report.screenshots.push(path.join(session.artifactDir, filename).replaceAll("\\", "/"));
  };

  const browser = await chromium.launch({ headless: true });
  const contextA = await browser.newContext({ viewport: MOBILE, locale: "ko-KR" });
  const contextB = await browser.newContext({ viewport: MOBILE, locale: "ko-KR" });
  const pageA = await contextA.newPage();
  const pageB = await contextB.newPage();
  watchPage(pageA, "A", report.diagnostics);
  watchPage(pageB, "B", report.diagnostics);
  const userA = session.users.find((user) => user.role === "a");
  const userB = session.users.find((user) => user.role === "b");
  const roomName = "오늘의 그림방";
  const submitBodies = [];
  for (const page of [pageA, pageB]) {
    page.on("response", async (response) => {
      if (!response.url().includes("/rpc/sketchfy_submit_guess")) return;
      submitBodies.push(await response.text().catch(() => ""));
    });
  }

  try {
    await step(1, "A 로그인", async () => {
      await pageA.goto(`${session.baseUrl}/`, { waitUntil: "domcontentloaded" });
      await pageA.locator(".recovery-landing").waitFor();
      await snap(pageA, "landing-390x844.png");
      await snap(pageA, "landing-768x1024.png", TABLET);
      await snap(pageA, "landing-1440x900.png", DESKTOP);
      await pageA.setViewportSize(MOBILE);
      await login(pageA, session.baseUrl, userA);
    });
    await step(2, "B 로그인", () => login(pageB, session.baseUrl, userB));
    await step(3, "A 프로필 UI 생성", () => createProfileThroughUi(pageA, session.baseUrl, userA, artifactDir, "profile-a-390x844.png"));
    report.screenshots.push(path.join(session.artifactDir, "profile-a-390x844.png").replaceAll("\\", "/"));
    await step(4, "B 프로필 UI 생성", () => createProfileThroughUi(pageB, session.baseUrl, userB, artifactDir, "profile-b-390x844.png"));
    report.screenshots.push(path.join(session.artifactDir, "profile-b-390x844.png").replaceAll("\\", "/"));
    await step(5, "A 로비 진입", async () => {
      await pageA.getByTestId("lobby-page").waitFor();
      await snap(pageA, "lobby-a-390x844.png");
      await snap(pageA, "lobby-a-768x1024.png", TABLET);
      await snap(pageA, "lobby-a-1440x900.png", DESKTOP);
      await pageA.setViewportSize(MOBILE);
      await pageA.goto(`${session.baseUrl}/profile`, { waitUntil: "domcontentloaded" });
      await pageA.getByTestId("profile-page").waitFor();
      await snap(pageA, "profile-complete-390x844.png");
      await snap(pageA, "profile-complete-768x1024.png", TABLET);
      await snap(pageA, "profile-complete-1440x900.png", DESKTOP);
      await pageA.goto(`${session.baseUrl}/lobby`, { waitUntil: "domcontentloaded" });
      await pageA.getByTestId("lobby-page").waitFor();
      await pageA.setViewportSize(MOBILE);
    });
    await step(6, "A classic 공개방 생성", async () => {
      await pageA.getByRole("button", { name: "방 만들기", exact: true }).first().click();
      const modal = pageA.getByTestId("create-room-modal");
      await modal.waitFor();
      await modal.locator("input").first().fill(roomName);
      const numeric = modal.locator('input[inputmode="numeric"]');
      await numeric.nth(0).fill("");
      assert(await numeric.nth(0).inputValue() === "", "Deleted maximum player value did not stay empty");
      await numeric.nth(0).fill("01");
      assert(await numeric.nth(0).inputValue() === "1", "01 was not normalized");
      await numeric.nth(0).fill("02");
      assert(await numeric.nth(0).inputValue() === "2", "02 was not normalized");
      await numeric.nth(1).fill("2");
      await numeric.nth(2).fill("90");
      await snap(pageA, "create-room-modal-390x844.png");
      await modal.getByRole("button", { name: "방 만들기", exact: true }).click();
      await pageA.waitForURL(/\/sketchfy\/room\/[0-9a-f-]+$/, { timeout: 15_000 });
    });
    await step(7, "room id와 code 확인", async () => {
      session.roomId = new URL(pageA.url()).pathname.split("/").at(-1);
      session.roomCode = (await pageA.locator(".room-code strong").textContent())?.trim() ?? null;
      assert(session.roomId && session.roomCode, "Room id/code unavailable");
      await updateSession(session);
    });
    await step(8, "B 공개방 목록 표시", async () => {
      await pageB.getByRole("button", { name: "새로고침", exact: true }).click();
      await pageB.locator(`[data-testid="room-card"][data-room-name="${roomName}"]`).waitFor({ timeout: 15_000 });
    });
    await step(9, "B 방 입장", async () => {
      await pageB.locator(`[data-testid="room-card"][data-room-name="${roomName}"]`).locator("button").click();
      await pageB.waitForURL(new RegExp(`/sketchfy/room/${session.roomId}$`), { timeout: 15_000 });
      await pageB.getByTestId("waiting-room").waitFor();
      if (onRoomJoined) await onRoomJoined(session);
    });
    await step(10, "양쪽 대기실 플레이어 2명", async () => {
      for (const page of [pageA, pageB]) {
        await page.getByTestId("waiting-room").waitFor();
        await page.locator(`[data-player-name="${userA.nickname}"]`).waitFor();
        await page.locator(`[data-player-name="${userB.nickname}"]`).waitFor();
      }
      const waitingChat = `waiting-chat-${session.runId}`;
      await pageA.locator(".room-chat input").fill(waitingChat);
      await pageA.locator(".room-chat form").getByRole("button").click();
      await pageB.getByTestId("waiting-messages").getByText(waitingChat, { exact: true }).waitFor({ timeout: 10_000 });
      await snap(pageA, "waiting-a-390x844.png");
      await snap(pageB, "waiting-b-390x844.png");
      await snap(pageA, "waiting-a-412x915.png", MOBILE_LARGE);
      await snap(pageA, "waiting-a-768x1024.png", TABLET);
      await snap(pageA, "waiting-a-1440x900.png", DESKTOP);
      await pageA.setViewportSize(MOBILE);
    });
    await step(11, "B 준비", async () => {
      await pageB.locator(".waiting-actions .btn-primary").click();
      await pageB.locator(`[data-player-name="${userB.nickname}"][data-ready="true"]`).waitFor();
    });
    await step(12, "A 준비 상태 Realtime 반영", async () => {
      await pageA.locator(`[data-player-name="${userB.nickname}"][data-ready="true"]`).waitFor({ timeout: 10_000 });
    });
    await step(13, "A 게임 시작", async () => {
      const start = pageA.getByRole("button", { name: "게임 시작", exact: true });
      await start.waitFor();
      const readyDeadline = Date.now() + 10_000;
      while (!(await start.isEnabled()) && Date.now() < readyDeadline) {
        await pageA.waitForTimeout(100);
      }
      assert(await start.isEnabled(), "Host start button remained disabled");
      await start.click();
    });
    await step(14, "양쪽 playing 진입", async () => {
      await Promise.all([
        pageA.getByTestId("live-game").waitFor({ timeout: 15_000 }),
        pageB.getByTestId("live-game").waitFor({ timeout: 15_000 }),
      ]);
    });

    let drawerPage;
    let guesserPage;
    let drawerUser;
    let guesserUser;
    await step(15, "drawer 식별", async () => {
      const aRole = await pageA.getByTestId("word-panel").getAttribute("data-role");
      drawerPage = aRole === "drawer" ? pageA : pageB;
      guesserPage = drawerPage === pageA ? pageB : pageA;
      drawerUser = drawerPage === pageA ? userA : userB;
      guesserUser = drawerPage === pageA ? userB : userA;
      assert(await guesserPage.getByTestId("word-panel").getAttribute("data-role") === "guesser", "Drawer roles inconsistent");
    });
    let firstWord = "";
    await step(16, "drawer 제시어 조회", async () => {
      const word = drawerPage.getByTestId("word-panel").locator("strong");
      await word.waitFor();
      const wordDeadline = Date.now() + 10_000;
      while (Date.now() < wordDeadline) {
        firstWord = (await word.textContent())?.trim() ?? "";
        if (firstWord && firstWord !== "…") break;
        await drawerPage.waitForTimeout(100);
      }
      assert(firstWord && firstWord !== "…", "Drawer word unavailable");
    });
    await step(17, "guesser 정답 비노출", async () => {
      const hidden = (await guesserPage.getByTestId("word-panel").locator("strong").textContent())?.trim() ?? "";
      assert(hidden !== firstWord && !hidden.includes(firstWord), "Guesser received the answer");
    });
    await step(18, "Canvas 선 동기화", async () => {
      await drawStroke(drawerPage, [[0.15, 0.2], [0.3, 0.35], [0.5, 0.5], [0.75, 0.65]]);
      report.canvas.black = await waitForCanvas(guesserPage, (stats) => stats.painted > 80, "Black stroke did not sync");
    });
    await step(19, "guesser 동일 선 표시", async () => {
      const local = await canvasStats(drawerPage);
      const remote = await canvasStats(guesserPage);
      assert(local.painted > 80 && remote.painted > 80, "Synced stroke missing");
      for (const page of [drawerPage, guesserPage]) {
        const viewportBox = await page.getByTestId("sketch-canvas-viewport").boundingBox();
        const canvasBox = await page.getByTestId("sketch-canvas").boundingBox();
        assert(viewportBox && canvasBox, "Canvas layout bounds unavailable");
        assert(canvasBox.width >= viewportBox.width * 0.9 || canvasBox.height >= viewportBox.height * 0.9, "Canvas left excessive unused board space");
      }
    });
    await step(20, "색상 변경 동기화", async () => {
      const redSwatch = drawerPage.locator('.color-swatch[data-color="#ef4444"]');
      await redSwatch.click();
      const colorDeadline = Date.now() + 3_000;
      while ((await redSwatch.getAttribute("aria-pressed")) !== "true" && Date.now() < colorDeadline) {
        await drawerPage.waitForTimeout(50);
      }
      assert(await redSwatch.getAttribute("aria-pressed") === "true", "Red color selection did not apply");
      await drawStroke(drawerPage, [[0.15, 0.58], [0.35, 0.58], [0.55, 0.58], [0.78, 0.58]]);
      report.canvas.red = await waitForCanvas(guesserPage, (stats) => stats.red > 30, "Red stroke did not sync");
    });
    await step(21, "굵기 변경 동기화", async () => {
      const range = drawerPage.locator('.canvas-toolbar input[type="range"]');
      await range.fill("16");
      assert(await range.inputValue() === "16", "Brush size selection did not apply");
      const before = await canvasStats(guesserPage);
      await drawStroke(drawerPage, [[0.15, 0.82], [0.35, 0.82], [0.55, 0.82], [0.78, 0.82]]);
      const after = await waitForCanvas(guesserPage, (stats) => stats.red > before.red + 100, "Thick stroke did not sync");
      assert(after.red - before.red > 100, "Brush size change not reflected");
      await snap(drawerPage, "game-drawer-390x844.png");
      await snap(guesserPage, "game-guesser-390x844.png");
      await snap(drawerPage, "game-drawer-768x1024.png", TABLET);
      await snap(drawerPage, "game-drawer-1440x900.png", DESKTOP);
      await drawerPage.setViewportSize(MOBILE);
    });
    await step(22, "지우개 동기화", async () => {
      await drawerPage.locator(".canvas-toolbar button.icon-tool").nth(2).click();
      const before = await canvasStats(guesserPage);
      await drawStroke(drawerPage, [[0.45, 0.1], [0.45, 0.35], [0.45, 0.6], [0.45, 0.9]]);
      const after = await waitForCanvas(guesserPage, (stats) => stats.painted < before.painted, "Eraser did not sync");
      report.canvas.erasedPixels = before.painted - after.painted;
    });
    await step(23, "undo 동기화", async () => {
      const before = await canvasStats(guesserPage);
      await drawerPage.locator(".canvas-toolbar button.icon-tool").nth(3).click();
      await waitForCanvas(guesserPage, (stats) => stats.painted > before.painted, "Undo did not restore erased pixels");
    });
    await step(24, "clear 동기화", async () => {
      await drawerPage.locator(".canvas-toolbar button.icon-tool").nth(4).click();
      await waitForCanvas(guesserPage, (stats) => stats.painted === 0, "Clear did not sync");
      await snap(drawerPage, "game-cleared-390x844.png");
      await drawerPage.setViewportSize(MOBILE);
    });
    await step(25, "guesser 오답 제출", async () => {
      const wrong = `wrong-${session.runId}`;
      await activateAnswerTab(guesserPage);
      await guesserPage.locator(".game-chat input").fill(wrong);
      const responsePromise = guesserPage.waitForResponse((response) => response.url().includes("/rpc/sketchfy_submit_guess"), { timeout: 10_000 });
      await guesserPage.locator(".game-chat form").getByRole("button").click();
      const response = await responsePromise;
      if (!response.ok()) throw new Error(`Wrong-guess RPC failed (${response.status()}): ${(await response.text()).slice(0, 280)}`);
      await drawerPage.getByTestId("game-messages").getByText(wrong, { exact: true }).waitFor({ timeout: 10_000 });
    });
    await step(26, "일반 채팅 표시", async () => {
      const chat = `chat-${session.runId}`;
      await drawerPage.locator(".game-chat input").fill(chat);
      await drawerPage.locator(".game-chat form").getByRole("button").click();
      await guesserPage.getByTestId("game-messages").getByText(chat, { exact: true }).waitFor({ timeout: 10_000 });
      await snap(drawerPage, "game-drawer-chat-390x844.png");
      await snap(guesserPage, "game-guesser-chat-390x844.png");
      await snap(drawerPage, "game-drawer-chat-412x915.png", MOBILE_LARGE);
      await snap(guesserPage, "game-guesser-chat-412x915.png", MOBILE_LARGE);
      await snap(drawerPage, "game-drawer-chat-768x1024.png", TABLET);
      await snap(guesserPage, "game-guesser-chat-768x1024.png", TABLET);
      await snap(drawerPage, "game-drawer-chat-1440x900.png", DESKTOP);
      await snap(guesserPage, "game-guesser-chat-1440x900.png", DESKTOP);
      await drawerPage.setViewportSize(MOBILE);
      await guesserPage.setViewportSize(MOBILE);
    });
    await step(27, "guesser 정답 제출", async () => {
      await activateAnswerTab(guesserPage);
      await guesserPage.locator(".game-chat input").fill(firstWord);
      await guesserPage.locator(".game-chat form").getByRole("button").click();
      const score = guesserPage.locator(`[data-testid="score-row"][data-player-name="${guesserUser.nickname}"] strong`);
      await score.waitFor();
      const deadline = Date.now() + 10_000;
      while (Date.now() < deadline && displayedScore(await score.textContent()) <= 0) {
        await guesserPage.waitForTimeout(100);
      }
      assert(displayedScore(await score.textContent()) > 0, "Correct guess did not update the score");
    });
    await step(28, "점수 갱신", async () => {
      const row = guesserPage.locator(`[data-testid="score-row"][data-player-name="${guesserUser.nickname}"] strong`);
      await row.waitFor();
      const score = displayedScore(await row.textContent());
      assert(score > 0, "Guesser score was not updated");
    });
    await step(29, "정답 문자열 payload 비노출", async () => {
      assert(submitBodies.length >= 2, "Guess RPC responses were not observed");
      assert(submitBodies.every((body) => !body.includes(firstWord)), "Answer leaked in submit response");
      await guesserPage.getByTestId("game-messages").getByText(firstWord, { exact: true }).waitFor({ timeout: 10_000 });
      await guesserPage.evaluate(() => new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve))));
      await snap(guesserPage, "game-correct-chat-390x844.png");
    });
    await step(30, "다음 라운드", async () => {
      await snap(pageA, "round-transition-390x844.png");
      await pageA.getByTestId("live-game").locator(".game-room-summary span").filter({ hasText: /2\/2/ }).waitFor({ state: "attached", timeout: 15_000 });
      await pageB.getByTestId("live-game").locator(".game-room-summary span").filter({ hasText: /2\/2/ }).waitFor({ state: "attached", timeout: 15_000 });
    });
    await step(31, "drawer 전환", async () => {
      const nextDrawerA = await pageA.getByTestId("word-panel").getAttribute("data-role");
      assert((nextDrawerA === "drawer" ? pageA : pageB) !== drawerPage, "Drawer did not rotate");
      drawerPage = nextDrawerA === "drawer" ? pageA : pageB;
      guesserPage = drawerPage === pageA ? pageB : pageA;
      drawerUser = drawerPage === pageA ? userA : userB;
      guesserUser = drawerPage === pageA ? userB : userA;
    });
    await step(32, "Canvas 라운드 초기화", async () => {
      await waitForCanvas(pageA, (stats) => stats.painted === 0, "A canvas not reset");
      await waitForCanvas(pageB, (stats) => stats.painted === 0, "B canvas not reset");
    });
    await step(33, "두 번째 라운드 수행", async () => {
      const wordLocator = drawerPage.getByTestId("word-panel").locator("strong");
      let word = (await wordLocator.textContent())?.trim() ?? "";
      const started = Date.now();
      while ((!word || word === "…") && Date.now() - started < 10_000) {
        await drawerPage.waitForTimeout(100);
        word = (await wordLocator.textContent())?.trim() ?? "";
      }
      assert(word && word !== "…", "Second drawer word unavailable");
      await drawStroke(drawerPage, [[0.2, 0.25], [0.4, 0.45], [0.6, 0.25], [0.8, 0.45]]);
      await waitForCanvas(guesserPage, (stats) => stats.painted > 50, "Second round canvas did not sync");
      await activateAnswerTab(guesserPage);
      await guesserPage.locator(".game-chat input").fill(word);
      await guesserPage.locator(".game-chat form").getByRole("button").click();
    });
    await step(34, "게임 종료", async () => {
      await Promise.all([
        pageA.getByTestId("result-page").waitFor({ timeout: 20_000 }),
        pageB.getByTestId("result-page").waitFor({ timeout: 20_000 }),
      ]);
    });
    await step(35, "결과 페이지 이동", async () => {
      assert(pageA.url().includes(`/result/${session.roomId}`), "A did not reach result");
      assert(pageB.url().includes(`/result/${session.roomId}`), "B did not reach result");
    });
    await step(36, "실제 최종 점수와 순위", async () => {
      for (const page of [pageA, pageB]) {
        const resultTable = page.locator(".result-table");
        await resultTable.locator(`[data-player-name="${userA.nickname}"]`).waitFor();
        await resultTable.locator(`[data-player-name="${userB.nickname}"]`).waitFor();
        assert(await resultTable.locator(".result-row:not(.result-head)").count() === 2, "Result ranking rows missing");
      }
      await snap(pageA, "result-a-390x844.png");
      await snap(pageA, "result-a-768x1024.png", TABLET);
      await snap(pageA, "result-a-1440x900.png", DESKTOP);
      await pageA.setViewportSize(MOBILE);
    });
    await step(37, "방 나가기", async () => {
      await pageA.locator(".result-actions").getByRole("button").click();
    });
    await step(38, "양쪽 로비 복귀", async () => {
      await Promise.all([
        pageA.waitForURL(new RegExp(`/sketchfy/room/${session.roomId}$`), { timeout: 15_000 }),
        pageB.waitForURL(new RegExp(`/sketchfy/room/${session.roomId}$`), { timeout: 15_000 }),
      ]);
      await Promise.all([pageA.getByTestId("waiting-room").waitFor(), pageB.getByTestId("waiting-room").waitFor()]);
    });
    await step(39, "종료 방 공개 waiting 목록 제외", async () => {
      await pageA.goto(`${session.baseUrl}/lobby`, { waitUntil: "domcontentloaded" });
      await pageA.getByRole("button", { name: "새로고침", exact: true }).click();
      await pageA.waitForTimeout(500);
      assert(await pageA.locator(`[data-room-name="${roomName}"]`).count() === 0, "Finished room remained public");
      const unrelatedRoundId = globalThis.crypto.randomUUID();
      const learningIdor = await blockedRpcProbe(pageA, session, "sketchfy_get_learning_progress", { p_user_id: userB.id });
      const vocabulary = await blockedRpcProbe(pageA, session, "sketchfy_save_vocabulary", {
        p_room_id: session.roomId,
        p_round_id: unrelatedRoundId,
        p_word_id: 1,
      });
      const difficulty = await blockedRpcProbe(pageA, session, "sketchfy_mark_word_difficulty", {
        p_room_id: session.roomId,
        p_round_id: unrelatedRoundId,
        p_word_id: 1,
        p_mark: "easy",
      });
      for (const probe of [learningIdor, vocabulary, difficulty]) {
        assert([400, 401, 403, 404].includes(probe.status), `Sensitive RPC unexpectedly succeeded (${probe.status})`);
      }
      report.security = {
        otherUserLearningBlocked: learningIdor.status,
        arbitraryVocabularyBlocked: vocabulary.status,
        arbitraryDifficultyBlocked: difficulty.status,
      };
    });

    report.realtime.aWebsockets = report.diagnostics.A.websocketCount;
    report.realtime.bWebsockets = report.diagnostics.B.websocketCount;
    report.realtime.presenceObserved = report.diagnostics.A.websocketCount > 0 && report.diagnostics.B.websocketCount > 0;
    assert(report.realtime.presenceObserved, "Realtime websocket not observed in both contexts");

    for (const [label, diagnostics] of Object.entries(report.diagnostics)) {
      diagnostics.consoleErrors = diagnostics.consoleErrors.map((value) => redact(value, session));
      diagnostics.pageErrors = diagnostics.pageErrors.map((value) => redact(value, session));
      diagnostics.failedRequests = diagnostics.failedRequests.map((value) => redact(value, session));
      diagnostics.badResponses = diagnostics.badResponses.map((value) => redact(value, session));
      diagnostics.badResponseDetails = diagnostics.badResponseDetails.map((value) => redact(value, session));
      let expectedConsoleAllowance = diagnostics.expectedBlockedResponses.length;
      diagnostics.expectedConsoleErrors = [];
      diagnostics.consoleErrors = diagnostics.consoleErrors.filter((value) => {
        if (
          expectedConsoleAllowance > 0 &&
          /^Failed to load resource: the server responded with a status of 400/.test(value)
        ) {
          diagnostics.expectedConsoleErrors.push(value);
          expectedConsoleAllowance -= 1;
          return false;
        }
        return true;
      });
      assert(diagnostics.consoleErrors.length === 0, `${label} console errors detected`);
      assert(diagnostics.pageErrors.length === 0, `${label} page errors detected`);
      assert(diagnostics.failedRequests.length === 0, `${label} failed requests detected`);
      assert(diagnostics.badResponses.length === 0, `${label} unexpected HTTP errors detected`);
    }

    report.status = "PASS";
    return report;
  } catch (error) {
    report.status = "FAIL";
    report.error = redact(error.message, session);
    await Promise.all([
      pageA.screenshot({ path: path.join(artifactDir, "failure-a-390x844.png"), fullPage: false }).catch(() => undefined),
      pageB.screenshot({ path: path.join(artifactDir, "failure-b-390x844.png"), fullPage: false }).catch(() => undefined),
    ]);
    report.failureState = {
      aUrl: pageA.url(),
      bUrl: pageB.url(),
      aWaiting: await pageA.getByTestId("waiting-room").count().catch(() => -1),
      bWaiting: await pageB.getByTestId("waiting-room").count().catch(() => -1),
      aGame: await pageA.getByTestId("live-game").count().catch(() => -1),
      bGame: await pageB.getByTestId("live-game").count().catch(() => -1),
      aResult: await pageA.getByTestId("result-page").count().catch(() => -1),
      bResult: await pageB.getByTestId("result-page").count().catch(() => -1),
    };
    for (let number = report.steps.length + 1; number <= 39; number += 1) {
      report.steps.push({ number, name: "미실행", status: "SKIPPED" });
    }
    throw Object.assign(error, { e2eReport: report });
  } finally {
    report.finishedAt = new Date().toISOString();
    await writeFile(path.join(artifactDir, "report.json"), `${JSON.stringify(report, null, 2)}\n`, "utf8");
    await contextA.close().catch(() => undefined);
    await contextB.close().catch(() => undefined);
    await browser.close().catch(() => undefined);
  }
}
