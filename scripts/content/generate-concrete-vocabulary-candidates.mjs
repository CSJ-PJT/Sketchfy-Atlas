/*
 * Builds a supplemental, concrete-noun candidate pool for the 2,000 word
 * drawing catalog. This never writes production data: every generated word is
 * subsequently translated, de-duplicated and reviewed by the normal review
 * script before it can be promoted.
 */
import { readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
const vocabularyLabel = process.env.SKETCHFY_VOCABULARY_LABEL ?? "2000";
const manifestPath = path.join(root, "artifacts", "vocabulary", `vocabulary-${vocabularyLabel}-candidate-manifest.json`);
const openAiPath = process.env.SKETCHFY_OPENAI_INFO_PATH;
const target = Number(process.env.SKETCHFY_CONCRETE_CANDIDATE_TARGET ?? 1400);
const supplementalOnly = process.argv.includes("--supplemental");
const rareOnly = process.argv.includes("--rare");
const extendedOnly = process.argv.includes("--extended");
const curatedOnly = process.argv.includes("--curated");

if (!openAiPath) throw new Error("CONCRETE_VOCABULARY_OPENAI_INFO_PATH_REQUIRED");
if (!Number.isInteger(target) || target < 1 || target > 2500) throw new Error("CONCRETE_VOCABULARY_TARGET_INVALID");

function setting(raw, names) {
  for (const name of names) {
    const match = raw.match(new RegExp(`^${name}\\s*[:=]\\s*(.+)$`, "m"));
    if (match?.[1]?.trim()) return match[1].trim();
  }
  return null;
}

function validKoreanNoun(value) {
  return /^[\uac00-\ud7a3]{1,8}$/u.test(String(value ?? "").trim());
}

const taxonomies = [
  "farm animals, pets, wild mammals", "birds, fish, reptiles, insects and sea animals",
  "fruit, vegetables, herbs and grains", "Korean meals, snacks, desserts and ingredients",
  "kitchenware, tableware and cooking tools", "home furniture, rooms and household objects",
  "bathroom, laundry and cleaning items", "clothes, shoes, bags and wearable accessories",
  "school items, books, art supplies and office tools", "musical instruments, stage items and toys",
  "sports equipment, playground equipment and camping gear", "cars, bicycles, trains, ships, aircraft and road objects",
  "trees, flowers, plants, mountains, rivers and weather phenomena", "buildings, stores, public places and travel landmarks",
  "construction tools, workshop tools and safety equipment", "phones, computers, cameras, appliances and electronic objects",
  "body parts, health objects and medical equipment", "clear visual occupations and uniforms",
  "Korean traditional objects, food and cultural landmarks", "beach, winter, farm and garden objects",
  "baby, child, family and daily-routine objects", "animals' homes, farm equipment and nature objects",
  "station, airport, harbor and city-street objects", "festival, holiday and celebration objects",
  "craft materials, stationery and hobby objects", "restaurant, market and grocery-store objects",
  "classroom, library and museum objects", "bedroom, living-room and balcony objects",
  "forest, jungle, desert and polar-region objects", "vehicle parts and travel accessories",
];

// A second pass uses deliberately narrower collections. It exists because a
// huge one-shot list tends to invent non-lexical compounds such as parts of a
// household object. These prompts request short, familiar dictionary headwords
// only; they are still passed through the independent localization reviewer.
const supplementalTaxonomies = [
  "common dog, cat, rabbit, horse, cow, sheep and pig vocabulary",
  "common forest animals and their immediately recognizable features",
  "common birds, common insects and common freshwater animals",
  "common sea animals that children can name and draw",
  "everyday fruit and vegetables sold at a Korean market",
  "everyday Korean meals and familiar international food",
  "baking, cooking and meal-serving objects",
  "basic bedroom objects and bedding",
  "basic living-room and dining-room objects",
  "basic bathroom and cleaning objects",
  "basic clothing, footwear and weather accessories",
  "basic classroom and stationery objects",
  "basic art, music and toy objects",
  "basic ball-sport, winter-sport and exercise equipment",
  "common road, vehicle and traffic objects",
  "common train, airport, harbor and travel objects",
  "common flowers, trees, garden objects and farm crops",
  "common mountains, rivers, sky and weather objects",
  "common shops, public buildings and city landmarks",
  "common home-repair, workshop and construction tools",
  "common phone, computer, camera and home-appliance objects",
  "clear body parts and everyday health-care objects",
  "clear occupations that have a distinctive outfit or tool",
  "familiar Korean traditional food, clothing and cultural objects",
  "playground, picnic, camping, beach and holiday objects",
  "market, restaurant, grocery and café objects",
  "library, museum, classroom and stage objects",
  "plants, seeds, rocks, shells, leaves and natural materials",
  "baby, child, family and pet-care objects",
  "home storage, laundry, kitchen and recycling objects",
];

const rareTaxonomies = [
  "recognizable Korean woodland, mountain and island animals not limited to pets",
  "recognizable desert, savanna and rainforest animals",
  "recognizable aquarium, reef and deep-sea animals",
  "recognizable birds of prey, water birds and garden birds",
  "recognizable mushrooms, nuts, berries and edible plants",
  "familiar bakery, dessert, ice-cream and café food objects",
  "familiar barbecue, picnic and camping food objects",
  "kitchen knives, measuring tools and food-storage objects",
  "recognizable Korean kitchen and market objects",
  "recognizable sewing, knitting and textile objects",
  "recognizable hair, beauty and personal-care objects",
  "recognizable eyewear, jewelry and fashion accessories",
  "recognizable board games, card games and arcade objects",
  "recognizable musical performance and recording objects",
  "recognizable water-sport and fishing equipment",
  "recognizable gym, martial-arts and racquet-sport equipment",
  "recognizable ski, ice, snow and winter outdoor equipment",
  "recognizable bicycle, motorcycle and car accessories",
  "recognizable railway, airport and ship-travel objects",
  "recognizable roadside, street-market and city-infrastructure objects",
  "recognizable gardening, farming and greenhouse objects",
  "recognizable rock, mineral, fossil and earth-science objects",
  "recognizable medical, dental and first-aid objects",
  "recognizable science-lab, telescope and weather-observation objects",
  "recognizable construction, woodworking and metalworking tools",
  "recognizable photography, cinema and broadcast objects",
  "recognizable Korean heritage, folk-art and traditional-play objects",
  "recognizable birthday, wedding and festival decoration objects",
  "recognizable beach, river, lake and mountain recreation objects",
  "recognizable storage, moving and recycling objects",
  "recognizable classroom, laboratory, library and office objects",
  "recognizable restaurant, bakery, hotel and hospital objects",
  "recognizable baby, pet and animal-care objects",
  "recognizable indoor plants, flowers and flower-arrangement objects",
  "recognizable emergency, rescue and safety objects",
  "recognizable postal, banking and shopping objects",
  "recognizable theater, circus and amusement-park objects",
  "recognizable castle, temple, palace and historic-building objects",
  "recognizable work uniforms, protective gear and occupational tools",
  "recognizable astronomy, spaceflight and planetarium objects",
];

const extendedTaxonomies = [
  "recognizable hand tools for woodworking, plumbing, painting and repair",
  "recognizable nuts, seeds, grains, beans and dried food ingredients",
  "recognizable Korean street-food, bakery and convenience-store food",
  "recognizable soup, stew, noodle and rice-dish ingredients",
  "recognizable fishing, diving, sailing and river-recreation equipment",
  "recognizable telescope, microscope, laboratory and classroom equipment",
  "recognizable dental, pharmacy, hospital and first-aid objects",
  "recognizable firefighter, police, rescue and construction safety gear",
  "recognizable camera, video, audio and lighting equipment",
  "recognizable printing, paper-craft, drawing and calligraphy supplies",
  "recognizable sewing, embroidery, weaving and leather-craft supplies",
  "recognizable gardening pots, seeds, soil, watering and pruning tools",
  "recognizable farm crops, orchard fruit and greenhouse equipment",
  "recognizable beach shells, seaweed, coral and coastal recreation objects",
  "recognizable snow, rain, wind, cloud and weather-observation objects",
  "recognizable mountain hiking, climbing, camping and picnic equipment",
  "recognizable train station, airport terminal, harbor and ticketing objects",
  "recognizable bicycle, motorcycle, car and road-maintenance accessories",
  "recognizable kitchen storage, fermentation and food-preservation objects",
  "recognizable laundry, closet, shoe-care and household-cleaning objects",
  "recognizable bedroom, nursery, pet-care and home-safety objects",
  "recognizable playground, amusement park, circus and festival objects",
  "recognizable board-game, card-game, puzzle and arcade objects",
  "recognizable orchestra, band, theater and stage-performance objects",
  "recognizable martial-art, racquet-sport, ball-sport and gym equipment",
  "recognizable winter-sport, skating, skiing and sledding equipment",
  "recognizable Korean traditional instruments, clothing and folk-play objects",
  "recognizable temple, palace, village and museum landmark objects",
  "recognizable flowers, leaves, mushrooms, stones and forest materials",
  "recognizable reptiles, amphibians, birds, insects and small sea animals",
];

// A deliberately compact final pool for filling the remaining 3,000-word
// capacity without reusing Japanese display translations already active in
// Classic. The same independent localization review is still mandatory.
const curatedTaxonomies = [
  "common postal, parcel-delivery and stationery objects",
  "common first-aid, clinic and pharmacy objects",
  "common measuring, navigation and science-class objects",
  "common fire-safety, traffic-safety and emergency objects",
  "common home electrical, battery and charging objects",
  "common garden, flower-arranging and plant-care objects",
  "common bakery, coffee-shop and ice-cream-shop objects",
  "common workshop, garage and bicycle-repair objects",
  "common theater, photo-studio and stage-lighting objects",
  "common aquarium, pet-shop and animal-care objects",
];

async function requestWords(apiKey, taxonomy) {
  const system = "Return JSON only. You curate a Korean draw-and-guess game. Generate exactly 30 unique common Korean concrete-noun dictionary headwords for the requested taxonomy. Every word must be a familiar standalone Korean noun of 1 to 8 Hangul syllables, visually drawable in 60 seconds, understandable to beginners, and unambiguous. Do not create compound parts, modifier phrases, variants, product names, or invented nouns (for example, do not produce 'broom holder', 'book spine sticker', or a noun plus a color/material). Exclude abstract concepts, actions, grammar, dates, directions, people names, brands, slurs, duplicates, and words that need a sentence to identify their meaning. Return {\\\"words\\\":[\\\"...\\\"]}.";
  let lastError = null;
  for (let attempt = 0; attempt < 2; attempt += 1) {
    try {
      const response = await fetch("https://api.openai.com/v1/chat/completions", {
        method: "POST",
        headers: { authorization: `Bearer ${apiKey}`, "content-type": "application/json" },
        signal: AbortSignal.timeout(45_000),
        body: JSON.stringify({
          model: process.env.SKETCHFY_LOCALIZATION_MODEL ?? "gpt-4.1-mini",
          temperature: 0.1,
          response_format: { type: "json_object" },
          messages: [{ role: "system", content: system }, { role: "user", content: taxonomy }],
        }),
      });
      if (!response.ok) throw new Error(`CONCRETE_VOCABULARY_OPENAI_${response.status}`);
      const body = await response.json();
      const words = JSON.parse(body.choices?.[0]?.message?.content ?? "{}").words;
      if (!Array.isArray(words)) throw new Error("CONCRETE_VOCABULARY_RESPONSE_INVALID");
      return words.map((word) => String(word).trim()).filter(validKoreanNoun);
    } catch (error) {
      lastError = error;
    }
  }
  throw lastError ?? new Error("CONCRETE_VOCABULARY_REQUEST_FAILED");
}

const [manifest, openAiRaw] = await Promise.all([
  readFile(manifestPath, "utf8").then(JSON.parse),
  readFile(openAiPath, "utf8"),
]);
const apiKey = setting(openAiRaw, ["OPENAI_API_KEY", "API_KEY", "OpenAI API Key"]) ?? openAiRaw.match(/sk-[A-Za-z0-9_-]{20,}/)?.[0] ?? null;
if (!apiKey) throw new Error("CONCRETE_VOCABULARY_OPENAI_KEY_UNAVAILABLE");

const known = new Set(manifest.candidates.map((candidate) => String(candidate.word_ko).normalize("NFC")));
const generated = [];
const selectedTaxonomies = curatedOnly ? curatedTaxonomies : extendedOnly ? extendedTaxonomies : rareOnly ? rareTaxonomies : supplementalOnly ? supplementalTaxonomies : taxonomies;
for (let index = 0; index < selectedTaxonomies.length && generated.length < target; index += 5) {
  const batch = selectedTaxonomies.slice(index, index + 5);
  const result = await Promise.all(batch.map((taxonomy) => requestWords(apiKey, taxonomy)));
  for (const words of result) {
    for (const word of words) {
      const normalized = word.normalize("NFC");
      if (known.has(normalized)) continue;
      known.add(normalized);
      generated.push(normalized);
      if (generated.length >= target) break;
    }
    if (generated.length >= target) break;
  }
}

const firstCandidateId = Math.max(0, ...manifest.candidates.map((candidate) => Number(candidate.candidateId) || 0)) + 1;
manifest.candidates.push(...generated.map((word_ko, index) => ({
  candidateId: firstCandidateId + index,
  word_ko,
  sourceRank: null,
  origin: "generated_concrete",
})));
manifest.generatedConcreteCandidateCount = generated.length;
manifest.availableCandidateCount = manifest.candidates.length;
manifest.generatedAt = new Date().toISOString();
await writeFile(manifestPath, `${JSON.stringify(manifest, null, 2)}\n`, "utf8");
console.log(`Concrete vocabulary candidates: added=${generated.length}, total=${manifest.candidates.length}`);
