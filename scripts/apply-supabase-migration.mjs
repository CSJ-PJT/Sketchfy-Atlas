import { readFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const migration = process.argv[2];
if (!migration) throw new Error("Usage: node scripts/apply-supabase-migration.mjs <migration-file>");
const keyFile = process.env.SKETCHFY_SUPABASE_INFO_PATH
  ?? "C:/Users/dan18/OneDrive/바탕 화면/Keys/Supabase Info.txt";
const keys = await readFile(keyFile, "utf8");
const value = (name) => {
  const match = keys.match(new RegExp(`^${name}\\s*[:=]\\s*(.+)$`, "m"));
  if (!match) throw new Error(`Protected setting unavailable: ${name}`);
  return match[1].trim();
};
const url = value("SUPABASE_URL");
const token = process.env.SKETCHFY_SUPABASE_MANAGEMENT_TOKEN ?? value("Supabase CLI access token");
const ref = new URL(url).hostname.split(".")[0];
const query = await readFile(path.resolve(root, migration), "utf8");
const response = await fetch(`https://api.supabase.com/v1/projects/${ref}/database/migrations`, {
  method: "POST",
  headers: { authorization: `Bearer ${token}`, "content-type": "application/json" },
  body: JSON.stringify({ name: path.basename(migration, ".sql"), query }),
});
if (!response.ok) {
  const detail = (await response.text()).slice(0, 1200).replace(/Bearer\s+\S+/giu, "Bearer [REDACTED]");
  throw new Error(`Migration API failed with HTTP ${response.status}: ${detail}`);
}
process.stdout.write(`Applied migration ${path.basename(migration)}\n`);
