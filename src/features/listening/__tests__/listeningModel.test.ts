import { expect, it } from "vitest"; import { listeningResult } from "../listeningModel";
it("keeps listening score separate", () => expect(listeningResult(4, 3, 2)).toEqual({ total: 4, correct: 3, incorrect: 1, accuracy: 75, bestCombo: 2 }));
