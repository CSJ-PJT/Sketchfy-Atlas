import { expect, it } from "vitest";
import { deserializeStroke, serializeStroke } from "../stroke";

it("stroke 직렬화/역직렬화", () => {
  const sample = [
    { x: 0.1, y: 0.2, pressure: 1, size: 5, color: "#000", tool: "pen" as const },
    { x: 0.2, y: 0.4, pressure: 0.8, size: 5, color: "#000", tool: "pen" as const },
  ];

  const serialized = serializeStroke(sample);
  const restored = deserializeStroke(serialized);

  expect(restored).toHaveLength(2);
  expect(restored[0].x).toBeCloseTo(0.1, 3);
  expect(restored[1].y).toBeCloseTo(0.4, 3);
});

