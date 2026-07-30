export type SeoulRegionId = "palace" | "market" | "subway" | "han-river" | "namsan" | "cafe";

export type ContentPack = {
  id: string;
  region?: SeoulRegionId;
  titleKey: string;
  descriptionKey: string;
  /** Learning is deliberately limited to reviewed IDs; Classic remains independent. */
  learningWordIds: number[];
  drawingWordIds: number[];
  missionId: `seoul_${string}`;
  status: "active" | "coming_soon";
};

// These are existing production IDs verified read-only against the current
// catalog. They are metadata for the season pack only: lesson selection still
// goes through the existing server-validated learning RPC and never promotes
// the full Classic pool into Learning.
const reviewedWords = {
  // Each Seoul card has five verified, enabled drawing terms. The smaller
  // learning arrays below deliberately retain only terms already marked for
  // learning; these packs must never promote the entire Classic pool.
  palace: { drawing: [2145, 935, 1465, 10229, 1420], learning: [935, 10229] },
  market: { drawing: [10069, 593, 862, 1502, 1487], learning: [10069, 593, 862] },
  subway: { drawing: [10182, 10067, 1054, 1430, 1643], learning: [1054] },
  "han-river": { drawing: [2132, 10079, 2091, 10107, 10066], learning: [10079, 10107, 10066] },
  namsan: { drawing: [1127, 10078, 2265, 3437, 3432], learning: [1127, 10078] },
  cafe: { drawing: [10064, 1379, 10040, 10043, 10230], learning: [10064, 10040, 10043, 10230] },
} as const;

export const SEOUL_CONTENT_PACKS: ContentPack[] = (Object.keys(reviewedWords) as SeoulRegionId[]).map((region) => ({
  id: `seoul_${region.replace("-", "_")}`,
  region,
  titleKey: `region${region === "han-river" ? "HanRiver" : region[0].toUpperCase() + region.slice(1)}`,
  descriptionKey: "atlasDescription",
  learningWordIds: [...reviewedWords[region].learning],
  drawingWordIds: [...reviewedWords[region].drawing],
  missionId: `seoul_${region.replace("-", "_")}`,
  status: "active",
}));

export function dailyPackForDate(date = new Date()) {
  const key = new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Seoul" }).format(date);
  const index = [...key].reduce((sum, char) => sum + char.charCodeAt(0), 0) % SEOUL_CONTENT_PACKS.length;
  return SEOUL_CONTENT_PACKS[index];
}
