# Korean Learning current audit

Audit date: 2026-07-29. This document distinguishes the retired generator from the reviewed replacement. Korean Learning and Korean Challenge remain **개편 중** in the public lobby until the release gate is complete.

## Language contract

| Value | Purpose | Never used for |
| --- | --- | --- |
| `uiLocale` | Navigation, buttons, and application chrome | Selecting a learner's definitions or answer choices |
| `nativeLanguage` / `supportLocale` | Definitions, translations, examples, and meaning choices | The Korean answer itself |
| `learningLanguage` | Always `ko`; the language the learner produces | UI copy selection |

If `nativeLanguage` is unset, the session cannot start. The learner chooses English, Japanese, Simplified Chinese, Spanish, or Korean-definition mode first.

## Retired generator audit and replacement

| Activity type | Previous prompt / answer source | Previous defect | Replacement contract | Persistence |
| --- | --- | --- | --- | --- |
| Word introduction | Random word surface form | A word could be tested before it was taught | Shows Korean word, support-language meaning and definition, romanization, reading, natural Korean example, localized example, and TTS | Not scored |
| Meaning choice | UI locale and mixed word values | Korean choices could include the Korean answer itself | Korean prompt; exactly four unique `supportLocale` meanings; one answer and three reviewed distractors | Attempt recorded after session completion |
| Korean recall | Empty input / repeated hint | No meaning, image, or context; translation could be accepted | Support-language meaning plus a blanked curated Korean context; canonical Korean/approved Korean aliases only | Core recall drives mastery |
| Syllable arrangement | Original syllable order and ghost slots | Could be correct before interaction | At least two syllables, guaranteed non-answer shuffle, empty slots, tap-to-add and remove | Attempt recorded |
| Sentence gap | Generic `이것은 ___입니다` | Ungrammatical and unrelated to part of speech | Blanks the exact curated `example_ko`; no generic template fallback | Core recall drives mastery |
| Hints | Repeated word / translation | `그날 · 그날` supplied no new information | Category, syllable count, initials, first syllable; answer only on explicit reveal | Hint stage is recorded |
| Result | Activity count treated as score | Wrong answers could render `6/6`; words duplicated | `completed`, `correct`, `incorrect`, `hinted`, and word-id-deduplicated remembered/review lists are separate | Server returns authoritative totals |
| Review | Device-session-only message | No durable review queue | Server writes one mastery update per unique word and schedules review | Existing learning events and word mastery tables |

## Eligibility gate

The server issues a short-lived learning session before any activity begins. Completion accepts attempts only for that authenticated user's exact five issued `word_id` values and support locale. A later session fills open places with scheduled review items, so a completed first lesson cannot leave the learner with an empty review experience.

An item is selectable only when it has an approved sense, category, difficulty, romanization, part of speech, a natural Korean example, and an approved translation, definition, and localized example for the support locale. Missing content is skipped; it is never filled with Korean echoes, unrelated Korean words, English fallback, or a generic sentence.

Ambiguous terms require an explicit learning sense. `거리` is currently curated as **distance**; street/road content is excluded from this learning item. The Classic answer system remains separate.

## Curated initial content set

`눈` is excluded from Learning until a learner-facing sense picker exists, while Classic separately accepts every approved snow and eye answer alias. This prevents a learner from being tested on an ambiguous unsensed meaning.

| Korean word | Learning sense | English | Japanese | Chinese | Spanish | Curated Korean example |
| --- | --- | --- | --- | --- | --- | --- |
| 거리 | distance | distance | 距離（きょり） | 距离 | distancia | 집에서 학교까지 거리가 멀어요. |
| 국수 | noodles | noodles | 麺（めん） | 面条 | fideos | 점심으로 국수를 먹었어요. |
| 관습 | custom | custom | 習慣（しゅうかん） | 习俗 | costumbre | 설날에는 여러 전통 관습이 있어요. |
| 그날 | that day | that day | その日（そのひ） | 那天 | ese día | 그날은 비가 왔어요. |
| 도자기 | pottery | pottery | 陶磁器（とうじき） | 陶瓷 | cerámica | 박물관에서 오래된 도자기를 봤어요. |

All five rows were checked for approved five-locale translation, reading where applicable, romanization, definition, and natural Korean/localized examples. `도자기` is a three-syllable arrangement item and is always shuffled before display.

## Review and mastery rule

- A session contains five unique words and six to eight assessed activities; introductions do not count as answers.
- A word is **remembered** only when a Korean typing or sentence recall is correct, no answer was revealed, and its activities contain no incorrect answer or excessive hint use.
- An incorrect answer, answer reveal, or excessive hint use puts the word in **review**. Lists are deduplicated by `word_id` and are mutually exclusive.
- Server schedule: wrong/reveal → roughly ten minutes; hinted success → next day; direct Korean recall success → seven days, then fourteen and thirty days after consecutive successful reviews.

## Scope protection

Classic rooms, Canvas, Realtime events, Classic scoring, ResultPage, and room creation are outside this rebuild. Korean Challenge remains unavailable because its earlier generator shared the invalid lesson content path.
