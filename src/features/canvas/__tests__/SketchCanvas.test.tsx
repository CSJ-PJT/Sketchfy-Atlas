import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { getCanvasFit, SketchCanvas } from "../SketchCanvas";

const toolLabels = {
  pen: "Pen",
  brush: "Brush",
  eraser: "Eraser",
  clear: "Clear",
  undo: "Undo",
  sizeLabel: "Size",
  colorLabel: "Color",
};

describe("SketchCanvas touch input", () => {
  beforeEach(() => {
    vi.stubGlobal("ResizeObserver", class {
      observe() {}
      disconnect() {}
    });
    vi.spyOn(HTMLCanvasElement.prototype, "getContext").mockReturnValue({
      clearRect: vi.fn(),
      save: vi.fn(),
      restore: vi.fn(),
      setTransform: vi.fn(),
      beginPath: vi.fn(),
      moveTo: vi.fn(),
      lineTo: vi.fn(),
      stroke: vi.fn(),
    } as unknown as CanvasRenderingContext2D);
    Object.defineProperty(HTMLCanvasElement.prototype, "setPointerCapture", { configurable: true, value: vi.fn() });
    Object.defineProperty(HTMLCanvasElement.prototype, "hasPointerCapture", { configurable: true, value: vi.fn(() => true) });
    Object.defineProperty(HTMLCanvasElement.prototype, "releasePointerCapture", { configurable: true, value: vi.fn() });
    vi.spyOn(HTMLCanvasElement.prototype, "getBoundingClientRect").mockReturnValue({
      x: 0, y: 0, top: 0, left: 0, right: 300, bottom: 200, width: 300, height: 200, toJSON: () => ({}),
    });
  });

  afterEach(() => {
    cleanup();
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
  });

  it("keeps drawing touch input on the canvas instead of bubbling to the page", () => {
    const onParentPointerDown = vi.fn();
    render(
      <div onPointerDown={onParentPointerDown}>
        <SketchCanvas readonly={false} brushColor="#111827" brushSize={4} toolLabels={toolLabels} onUndo={() => undefined} onClear={() => undefined} />
      </div>,
    );

    const canvas = screen.getByTestId("sketch-canvas");
    expect(canvas).toHaveClass("sketch-canvas");

    fireEvent.pointerDown(canvas, { pointerId: 1, clientX: 20, clientY: 20, pressure: 1 });
    expect(onParentPointerDown).not.toHaveBeenCalled();

    const touchMove = new Event("touchmove", { bubbles: true, cancelable: true });
    expect(canvas.dispatchEvent(touchMove)).toBe(false);

    fireEvent.pointerUp(canvas, { pointerId: 1, clientX: 80, clientY: 20, pressure: 1 });
  });

  it("keeps the full canvas in the flexible board row for readonly guessers", () => {
    render(
      <SketchCanvas readonly brushColor="#111827" brushSize={4} toolLabels={toolLabels} onUndo={() => undefined} onClear={() => undefined} />,
    );

    const viewport = screen.getByTestId("sketch-canvas-viewport");
    expect(viewport).toHaveStyle({ gridRow: "2", width: "100%", height: "100%" });
  });
});

describe("SketchCanvas remote coordinate space", () => {
  it("fits a complete 4:3 canvas inside portrait and landscape spaces", () => {
    const portrait = getCanvasFit(300, 500);
    const landscape = getCanvasFit(500, 300);

    expect(portrait).toEqual({ width: 300, height: 225 });
    expect(landscape).toEqual({ width: 400, height: 300 });
    expect(portrait.width / portrait.height).toBeCloseTo(landscape.width / landscape.height);
    expect(portrait.width).toBeLessThanOrEqual(300);
    expect(portrait.height).toBeLessThanOrEqual(500);
    expect(landscape.width).toBeLessThanOrEqual(500);
    expect(landscape.height).toBeLessThanOrEqual(300);
  });
});
