import { readFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const migrationDir = path.join(root, "supabase", "migrations");
const names = [
  "20260728000101_seed_word_translations_01.sql",
  "20260728000102_seed_word_translations_02.sql",
  "20260728000103_seed_word_translations_03.sql",
  "20260728000104_seed_word_translations_04.sql",
  "20260728000105_seed_word_translations_05.sql",
  "20260729000000_fix_bibimbap_romanization.sql",
];
const source = await Promise.all(names.map((name) => readFile(path.join(migrationDir, name), "utf8"))).then((parts) => parts.join("\n"));

const banned = ["bibimbab"];
const errors = banned.filter((value) => source.includes(value));
if (errors.length !== 1 || !source.includes("romanization = 'bibimbap'")) {
  process.stderr.write("Romanization quality check failed: required correction migration is missing.\n");
  process.exitCode = 1;
} else {
  process.stdout.write("Romanization quality check passed; legacy typo is corrected by a forward-only migration.\n");
}
