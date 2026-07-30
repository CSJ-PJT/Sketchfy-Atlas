import { chromium } from "@playwright/test";
import { mkdir, writeFile } from "node:fs/promises";
import path from "node:path";
import { PROJECT_ROOT } from "./create-temp-users.mjs";

const VIEWPORTS = {
  mobile390: { width: 390, height: 844 },
  mobile412: { width: 412, height: 915 },
  tablet: { width: 768, height: 1024 },
  desktop: { width: 1440, height: 900 },
  wide: { width: 1920, height: 1080 },
};

function assert(condition, message) {
  if (!condition) throw new Error(message);
}

export async function runAtlas2Browser(session) {
  const artifactDir = path.join(PROJECT_ROOT, "artifacts", "atlas-2-seoul-season", session.runId);
  await mkdir(artifactDir, { recursive: true });
  const report = { runId: session.runId, status: "RUNNING", routes: [], screenshots: [], consoleErrors: [], pageErrors: [], badResponses: [] };
  const browser = await chromium.launch({ headless: true });
  const context = await browser.newContext({ viewport: VIEWPORTS.mobile390, locale: "ko-KR", timezoneId: "Asia/Seoul" });
  const page = await context.newPage();
  page.on("console", (message) => { if (message.type() === "error") report.consoleErrors.push(message.text()); });
  page.on("pageerror", (error) => report.pageErrors.push(error.message));
  page.on("response", (response) => {
    if ([400, 401, 403, 404, 500].includes(response.status())) report.badResponses.push(`${response.status()} ${response.request().method()} ${response.url()}`);
  });

  const screenshot = async (name, viewport) => {
    await page.setViewportSize(viewport);
    await page.evaluate(() => globalThis.scrollTo(0, 0));
    await page.screenshot({ path: path.join(artifactDir, name), fullPage: false });
    report.screenshots.push(path.join("artifacts", "atlas-2-seoul-season", session.runId, name).replaceAll("\\", "/"));
  };
  const visit = async (route, name, readySelector = ".atlas-page") => {
    await page.goto(`${session.baseUrl}${route}`, { waitUntil: "domcontentloaded" });
    await page.locator(readySelector).first().waitFor({ timeout: 15_000 });
    report.routes.push(route);
    await screenshot(`${name}-390x844.png`, VIEWPORTS.mobile390);
    await screenshot(`${name}-412x915.png`, VIEWPORTS.mobile412);
    await screenshot(`${name}-768x1024.png`, VIEWPORTS.tablet);
    await screenshot(`${name}-1440x900.png`, VIEWPORTS.desktop);
    await screenshot(`${name}-1920x1080.png`, VIEWPORTS.wide);
  };

  try {
    const user = session.users.find((candidate) => candidate.role === "a");
    assert(user, "Atlas E2E user unavailable");
    await page.goto(`${session.baseUrl}/login`, { waitUntil: "domcontentloaded" });
    await page.locator("#login-email").fill(user.email);
    await page.locator("#login-password").fill(user.password);
    await page.locator("form button[type=submit]").click();
    await page.waitForURL(/\/sketchfy\/(lobby|profile)$/, { timeout: 15_000 });

    await page.goto(`${session.baseUrl}/profile`, { waitUntil: "domcontentloaded" });
    const profileForm = page.locator(".profile-form");
    await profileForm.waitFor({ timeout: 15_000 });
    await profileForm.locator("input").first().fill(user.nickname);
    await profileForm.locator("select").first().selectOption("ko");
    await profileForm.locator("button[type=submit]").click();
    await page.waitForURL(/\/sketchfy\/lobby$/, { timeout: 15_000 });

    await visit("/home", "home");
    await visit("/play", "play");
    await visit("/learn", "learn");
    await visit("/atlas", "atlas");
    await visit("/profile", "profile", "[data-testid=profile-page]");

    await page.goto(`${session.baseUrl}/atlas/palace`, { waitUntil: "domcontentloaded" });
    await page.locator(".atlas-mission-page").waitFor({ timeout: 15_000 });
    await page.locator(".atlas-mission-stage button").click();
    await page.locator(".atlas-pack-words li").first().waitFor({ timeout: 15_000 });
    assert(await page.locator(".atlas-pack-words li").count() >= 2, "Atlas mission did not display its reviewed learning terms");
    const option = page.locator(".atlas-quiz-options button").first();
    await option.click();
    const finish = page.locator(".atlas-finish-mission");
    await finish.waitFor({ timeout: 10_000 });
    assert(await finish.isEnabled(), "Atlas mission completion did not unlock after the correct culture choice");
    await finish.click();
    await page.locator(".atlas-mission-stage.success").waitFor({ timeout: 15_000 });
    await screenshot("mission-complete-390x844.png", VIEWPORTS.mobile390);

    assert(report.consoleErrors.length === 0, "Atlas 2 browser console errors detected");
    assert(report.pageErrors.length === 0, "Atlas 2 browser page errors detected");
    assert(report.badResponses.length === 0, "Atlas 2 browser HTTP errors detected");
    report.status = "PASS";
    return report;
  } catch (error) {
    report.status = "FAIL";
    report.error = String(error?.message ?? error);
    throw error;
  } finally {
    await writeFile(path.join(artifactDir, "report.json"), `${JSON.stringify(report, null, 2)}\n`, "utf8");
    await context.close().catch(() => undefined);
    await browser.close().catch(() => undefined);
  }
}
