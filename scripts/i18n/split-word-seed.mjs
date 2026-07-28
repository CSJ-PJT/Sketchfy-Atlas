import { readFile, writeFile } from "node:fs/promises";

const sourceUrl = new URL("../../supabase/migrations/20260728000100_seed_word_translations.sql", import.meta.url);
const source = await readFile(sourceUrl, "utf8");
const cteMarker = "with translations (\n";
const valuesMarker = ") as (\n  values\n  ";
const suffixMarker = "\n)\ninsert into public.sketchfy_word_translations";
const cteStart = source.indexOf(cteMarker);
const valuesStart = source.indexOf(valuesMarker, cteStart);
const suffixStart = source.indexOf(suffixMarker, valuesStart);
if (cteStart < 0 || valuesStart < 0 || suffixStart < 0) throw new Error("Seed migration format was not recognized");

const setup = source.slice(0, cteStart);
const cteHeader = source.slice(cteStart, valuesStart + valuesMarker.length);
const tupleBlock = source.slice(valuesStart + valuesMarker.length, suffixStart);
const suffix = source.slice(suffixStart);
const tuples = tupleBlock.split(",\n  ");
if (tuples.length !== 1150) throw new Error(`Expected 1150 tuples, got ${tuples.length}`);

const chunkSize = 230;
for (let index = 0; index < Math.ceil(tuples.length / chunkSize); index += 1) {
  const chunk = tuples.slice(index * chunkSize, (index + 1) * chunkSize);
  const version = String(index + 1).padStart(2, "0");
  const file = new URL(`../../supabase/migrations/202607280001${version}_seed_word_translations_${version}.sql`, import.meta.url);
  await writeFile(file, `${index === 0 ? setup : ""}${cteHeader}${chunk.join(",\n  ")}${suffix}`, "utf8");
}
process.stdout.write("Split word translation seed into 5 bounded migrations.\n");
