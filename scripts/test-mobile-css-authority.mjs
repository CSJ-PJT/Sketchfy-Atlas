/* global console, process */
import { readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";

const root = process.cwd();
const stylesDir = join(root, "src", "styles");
const authorityFile = "chat-ui.css";
const authorityPath = join(stylesDir, authorityFile);
const geometrySelectors = [
  "live-game", "game-layout", "score-panel", "score-row", "game-chat", "chat-panel--game",
  "chat-message-list", "chat-composer", "player-chat-bubble", "initial-quiz-game",
  "initial-quiz-game__layout", "initial-quiz-game__scores",
];
const selectorPattern = new RegExp(`\\.(?:${geometrySelectors.join("|")})(?=[.:#\\[>\\s,]|$)`);
const geometryProperties = new Set([
  "display", "grid-template-columns", "grid-template-rows", "grid-template-areas", "grid-column",
  "height", "min-height", "max-height", "overflow", "overflow-x", "overflow-y", "flex",
  "flex-direction", "grid-template", "align-content", "padding", "gap",
]);

function parseDeclarations(body) {
  return Object.fromEntries([...body.matchAll(/([\w-]+)\s*:\s*([^;{}]+)/g)].map(([, property, value]) => [property, value.trim()]));
}

function mobileRules(css, inMobile = false) {
  const rules = [];
  for (let index = 0; index < css.length;) {
    const open = css.indexOf("{", index);
    if (open < 0) break;
    const header = css.slice(index, open).trim();
    let depth = 1;
    let cursor = open + 1;
    while (cursor < css.length && depth) {
      if (css[cursor] === "{") depth += 1;
      if (css[cursor] === "}") depth -= 1;
      cursor += 1;
    }
    if (depth) throw new Error("CSS_PARSE_UNBALANCED");
    const body = css.slice(open + 1, cursor - 1);
    if (header.startsWith("@media")) {
      rules.push(...mobileRules(body, inMobile || /max-width\s*:/i.test(header)));
    } else if (!header.startsWith("@")) {
      rules.push({ selector: header, declarations: parseDeclarations(body), mobile: inMobile });
    }
    index = cursor;
  }
  return rules;
}

function relevantGeometryRules(css) {
  return mobileRules(css).filter((rule) => rule.mobile && selectorPattern.test(rule.selector));
}

function forbidden(rule) {
  const values = rule.declarations;
  const selector = rule.selector;
  const has = (property, pattern) => pattern.test(values[property] ?? "");
  const gameChat = /\.(?:game-chat|chat-panel--game)\b/.test(selector);
  const score = /\.score-panel\b/.test(selector);
  const gameLayout = /\.game-layout\b/.test(selector);
  const initials = /\.initial-quiz-game(?:__layout|__scores)?\b/.test(selector);
  if (gameChat && (has("height", /\b112px\b/) || has("min-height", /\b112px\b/))) return "LEGACY_112PX";
  if (score && (has("height", /\b(?:40|68)px\b/) || has("overflow-y", /hidden/))) return "LEGACY_SCORE_CLIP";
  if (score && has("overflow-x", /auto|scroll/) && /(?:flex|inline-flex)/.test(values.display ?? "")) return "LEGACY_PLAYER_STRIP";
  if (gameLayout && has("grid-template-rows", /\b112px\b/)) return "LEGACY_112PX";
  if (initials && (has("height", /\b(?:112|40|68)px\b/) || has("min-height", /\b112px\b/))) return "LEGACY_INITIALS";
  return null;
}

function assertFixtures() {
  const authority = "@media (max-width:640px){.game-layout{grid-template-rows:auto minmax(0,1fr) clamp(180px,28dvh,260px)}.score-panel{display:grid;grid-template-columns:repeat(3,minmax(0,1fr))}.game-chat{height:clamp(180px,28dvh,260px)}}";
  const legacyChat = "@media (max-width:640px){.game-chat{height:112px}}";
  const legacyStrip = "@media (max-width:640px){.score-panel{display:flex;overflow-x:auto}}";
  const unrelated = "@media (max-width:640px){.profile-stat{height:112px}}";
  if (relevantGeometryRules(authority).some(forbidden)) throw new Error("FIXTURE_AUTHORITY_FALSE_POSITIVE");
  if (!relevantGeometryRules(legacyChat).some((rule) => forbidden(rule) === "LEGACY_112PX")) throw new Error("FIXTURE_112PX_FALSE_NEGATIVE");
  if (!relevantGeometryRules(legacyStrip).some((rule) => forbidden(rule) === "LEGACY_PLAYER_STRIP")) throw new Error("FIXTURE_STRIP_FALSE_NEGATIVE");
  if (relevantGeometryRules(unrelated).length) throw new Error("FIXTURE_UNRELATED_FALSE_POSITIVE");
}

function importGraph() {
  const entry = readFileSync(join(root, "src", "main.tsx"), "utf8");
  const imports = [...entry.matchAll(/import\s+["'](.+?\.css)["'];/g)].map((match) => match[1]);
  const files = imports.map((specifier) => specifier.replace("./styles/", ""));
  if (!files.includes(authorityFile)) throw new Error("AUTHORITY_NOT_IN_ENTRY_GRAPH");
  for (const file of files) {
    const css = readFileSync(join(stylesDir, file), "utf8");
    if (/^\s*@import/m.test(css)) throw new Error(`UNTRACKED_CSS_IMPORT=${file}`);
  }
  return { entry: "src/main.tsx", files };
}

function sourceCheck() {
  assertFixtures();
  const graph = importGraph();
  const authority = readFileSync(authorityPath, "utf8");
  const required = [
    /grid-template-columns\s*:\s*repeat\(3,minmax\(0,1fr\)\)/,
    /grid-template-areas\s*:\s*["']score["']\s*["']canvas["']\s*["']chat["']/,
    /height\s*:\s*clamp\(180px,28dvh,260px\)/,
    /\.chat-message-list\{[^}]*overflow\s*:\s*auto/s,
    /\.live-game\{[^}]*height\s*:\s*100%!important/s,
    /\.game-hud \.word-panel\{[^}]*display\s*:\s*grid!important/s,
    /\.initial-quiz-game__layout\{[^}]*clamp\(180px,28dvh,260px\)/s,
  ];
  if (required.some((pattern) => !pattern.test(authority))) throw new Error("AUTHORITY_CONTRACT_MISSING");

  const conflicts = [];
  const duplicateRules = [];
  for (const file of graph.files) {
    const css = readFileSync(join(stylesDir, file), "utf8");
    const rules = relevantGeometryRules(css);
    for (const rule of rules) {
      const legacy = forbidden(rule);
      if (legacy) conflicts.push({ file, legacy, selector: rule.selector });
      const ownedProperties = Object.keys(rule.declarations).filter((property) => geometryProperties.has(property));
      if (file !== authorityFile && ownedProperties.length) duplicateRules.push({ file, selector: rule.selector, properties: ownedProperties });
    }
  }
  if (conflicts.length) throw new Error(`LEGACY_MOBILE_GEOMETRY=${JSON.stringify(conflicts)}`);
  if (duplicateRules.length) throw new Error(`DUPLICATE_MOBILE_GEOMETRY=${JSON.stringify(duplicateRules)}`);

  console.log(`ACTUAL_CSS_IMPORT_GRAPH=${graph.entry} -> ${graph.files.join(" -> ")}`);
  console.log("CSS_IMPORT_ORDER_DEPENDENT=NO");
  console.log("LEGACY_112PX_RULES=0");
  console.log("LEGACY_PLAYER_STRIP_RULES=0");
  console.log("DUPLICATE_GEOMETRY_RULES=0");
  console.log("CSS_AUTHORITY_STATIC=PASS");
}

function compiledCheck() {
  const assets = join(root, "dist", "assets");
  const compiled = readdirSync(assets).filter((file) => file.endsWith(".css")).map((file) => readFileSync(join(assets, file), "utf8")).join("\n");
  if (!/clamp\(180px,28dvh,260px\)/.test(compiled)) throw new Error("COMPILED_CHAT_CONTRACT_MISSING");
  if (!/repeat\(3,minmax\(0,1fr\)\)/.test(compiled)) throw new Error("COMPILED_PLAYER_GRID_MISSING");
  if (/\.game-chat[^{}]*\{[^}]*?(?:min-)?height:112px/s.test(compiled)) throw new Error("COMPILED_LEGACY_112PX");
  if (/\.score-panel[^{}]*\{[^}]*?(?:height:(?:40px|68px)|overflow-y:hidden)/s.test(compiled)) throw new Error("COMPILED_SCORE_CLIP");
  console.log("COMPILED_CSS_AUTHORITY=PASS");
}

if (process.argv.includes("--compiled")) compiledCheck();
else sourceCheck();
