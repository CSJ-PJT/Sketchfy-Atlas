import type { PointerEventData } from "../types/domain";

export function serializeStroke(points: PointerEventData[]): string {
  return points
    .map((p) => `${p.x.toFixed(4)},${p.y.toFixed(4)},${p.pressure.toFixed(2)},${p.size},${p.color},${p.tool}`)
    .join("|");
}

export function deserializeStroke(payload: string): PointerEventData[] {
  if (!payload) return [];
  return payload.split("|").map((entry) => {
    const [x, y, pressure, size, color, tool] = entry.split(",");
    return {
      x: Number.parseFloat(x),
      y: Number.parseFloat(y),
      pressure: Number.parseFloat(pressure),
      size: Number.parseFloat(size),
      color: color ?? "#000000",
      tool: (tool as "pen" | "eraser") ?? "pen",
    };
  });
}
