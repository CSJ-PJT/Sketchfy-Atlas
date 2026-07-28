import { describe, expect, it } from "vitest";
import { canHostStartGame, pickNextDrawer, pickNextDrawerIndex } from "../game";

describe("drawer rotation", () => {
  it("���� �ε��� ���", () => {
    expect(pickNextDrawerIndex("b", ["a", "b", "c"])).toBe(2);
    expect(pickNextDrawer("b", ["a", "b", "c"])).toBe("c");
  });

  it("���簡 ������ ù ���", () => {
    expect(pickNextDrawer("x", ["a", "b"])) .toBe("a");
  });
});

describe("2v2 start gate", () => {
  const players = [
    { user_id: "host", is_ready: false, team_key: "red" as const },
    { user_id: "blue-1", is_ready: true, team_key: "blue" as const },
    { user_id: "red-2", is_ready: true, team_key: "red" as const },
    { user_id: "blue-2", is_ready: true, team_key: "blue" as const },
  ];

  it("requires a balanced ready roster of exactly four players", () => {
    expect(canHostStartGame("host", "host", players, "team")).toBe(true);
    expect(canHostStartGame("host", "host", players.slice(0, 3), "team")).toBe(false);
    expect(canHostStartGame("host", "blue-1", players, "team")).toBe(false);
  });
});
