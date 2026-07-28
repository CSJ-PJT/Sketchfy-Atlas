import { describe, expect, it } from "vitest";
import { normalizeGuess, normalizeText } from "../normalize";

describe("normalizeText", () => {
  it("���� ������ �ҹ��� ��ȯ", () => {
    expect(normalizeText("  SoMe   Text ")).toBe("some text");
  });
});

describe("normalizeGuess", () => {
  it("����� ������ ����ȭ", () => {
    expect(normalizeGuess("  Hello,  World! ")).toBe("hello world");
  });
});
