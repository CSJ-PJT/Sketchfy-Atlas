import { readFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const expected = {
  "remote-chromium-390": 5,
  "remote-chromium-412": 5,
  "remote-chromium-1440": 3,
};
let failures = 0;
let total = 0;
for (const [project, count] of Object.entries(expected)) {
  let passed = 0;
  for (let index = 0; index < count; index += 1) {
    const file = path.join(root, "artifacts", "remote-stroke", "runs", project, String(index).padStart(2, "0"), "summary.json");
    try {
      const summary = JSON.parse(await readFile(file, "utf8"));
      const valid = summary.status === "PASS" && summary.retries === 0 && summary.exitCode === 0 && summary.cleanupCompleted === true && ["S1", "S2", "S3", "S4", "S5"].every((step) => summary.completedSteps.includes(step));
      if (valid) passed += 1; else failures += 1;
    } catch {
      failures += 1;
    }
    total += 1;
  }
  process.stdout.write(`${project}: ${passed}/${count}\n`);
}
process.stdout.write(`total: ${total - failures}/${total}\n`);
process.exitCode = failures === 0 ? 0 : 1;
