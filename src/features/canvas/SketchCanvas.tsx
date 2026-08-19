import { Brush, Eraser, PenLine, Trash2, Undo2 } from "lucide-react";
import { forwardRef, type CSSProperties, type PointerEvent, type TouchEvent as ReactTouchEvent, useEffect, useImperativeHandle, useRef, useState } from "react";
import type { PointerEventData, ToolType } from "../../types/domain";

const DRAWING_ASPECT_RATIO = 4 / 3;

export function getCanvasFit(width: number, height: number) {
  if (width <= 0 || height <= 0) return { width: 0, height: 0 };
  if (width / height > DRAWING_ASPECT_RATIO) {
    return { width: height * DRAWING_ASPECT_RATIO, height };
  }
  return { width, height: width / DRAWING_ASPECT_RATIO };
}

export type SketchCanvasHandle = {
  drawPoints: (points: PointerEventData[]) => void;
  commitStroke: (points: PointerEventData[]) => void;
  clearCanvas: () => void;
  undoStroke: () => void;
  getHistory: () => PointerEventData[][];
  setHistory: (history: PointerEventData[][]) => void;
};

type SketchCanvasProps = {
  readonly: boolean;
  brushColor: string;
  brushSize: number;
  toolLabels: {
    pen: string;
    brush: string;
    eraser: string;
    clear: string;
    undo: string;
    sizeLabel: string;
    colorLabel: string;
    colorNames?: string[];
  };
  onStrokeStart?: (point: PointerEventData) => void;
  onStrokePoints?: (points: PointerEventData[]) => void;
  onStrokeEnd?: (points: PointerEventData[]) => void;
  onUndo: () => void;
  onClear: () => void;
};

export const SketchCanvas = forwardRef<SketchCanvasHandle, SketchCanvasProps>(function SketchCanvas(
  { readonly, brushColor, brushSize: initialSize, toolLabels, onStrokeStart, onStrokePoints, onStrokeEnd, onUndo, onClear },
  ref,
) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const viewportRef = useRef<HTMLDivElement>(null);
  const historyRef = useRef<PointerEventData[][]>([]);
  const pendingRemoteStrokeRef = useRef<PointerEventData[]>([]);
  const pathRef = useRef<PointerEventData[]>([]);
  const drawingRef = useRef(false);
  const activePointerIdRef = useRef<number | null>(null);
  const activeTouchIdRef = useRef<number | null>(null);
  // Mobile Safari can emit Pointer Events and Touch Events for the same touch.
  // Once a touch stream is observed, keep it on that one path to avoid dropping
  // a stroke when pointer capture is unavailable.
  const touchInputRef = useRef(false);
  const [tool, setTool] = useState<ToolType>("pen");
  const [color, setColor] = useState(brushColor);
  const [size, setSize] = useState(initialSize);
  const [historyVersion, setHistoryVersion] = useState(0);
  const palette = ["#111827", "#ffffff", "#ef4444", "#f97316", "#facc15", "#22c55e", "#14b8a6", "#3b82f6", "#6366f1", "#8b5cf6", "#ec4899", "#92400e"];

  const drawPoints = (points: PointerEventData[], trackRemote = true) => {
    const canvas = canvasRef.current;
    const context = canvas?.getContext("2d");
    if (!canvas || !context || points.length < 2) return;
    const first = points[0];
    context.globalCompositeOperation = first.tool === "eraser" ? "destination-out" : "source-over";
    context.globalAlpha = first.tool === "brush" ? 0.82 : 1;
    context.strokeStyle = first.color;
    context.lineWidth = first.tool === "brush" ? first.size * 1.6 : first.size;
    context.lineCap = "round";
    context.lineJoin = "round";
    context.beginPath();
    context.moveTo(first.x * canvas.clientWidth, first.y * canvas.clientHeight);
    for (const point of points.slice(1)) {
      context.lineTo(point.x * canvas.clientWidth, point.y * canvas.clientHeight);
    }
    context.stroke();
    if (trackRemote) {
      const pending = pendingRemoteStrokeRef.current;
      for (const point of points) {
        const last = pending.at(-1);
        if (!last || last.x !== point.x || last.y !== point.y) pending.push(point);
      }
    }
  };

  const redraw = () => {
    const canvas = canvasRef.current;
    const context = canvas?.getContext("2d");
    if (!canvas || !context) return;
    context.save();
    context.setTransform(1, 0, 0, 1, 0, 0);
    context.clearRect(0, 0, canvas.width, canvas.height);
    context.restore();
    for (const stroke of historyRef.current) drawPoints(stroke, false);
    if (pendingRemoteStrokeRef.current.length > 1) {
      const pending = pendingRemoteStrokeRef.current;
      pendingRemoteStrokeRef.current = [];
      drawPoints(pending, false);
    }
  };

  const resize = () => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const available = viewportRef.current?.getBoundingClientRect();
    if (!available) return;
    const fit = getCanvasFit(available.width, available.height);
    canvas.style.setProperty("width", `${fit.width}px`, "important");
    canvas.style.setProperty("height", `${fit.height}px`, "important");
    const bounds = canvas.getBoundingClientRect();
    const ratio = window.devicePixelRatio || 1;
    const nextWidth = Math.max(1, Math.round(bounds.width * ratio));
    const nextHeight = Math.max(1, Math.round(bounds.height * ratio));
    if (canvas.width === nextWidth && canvas.height === nextHeight) return;
    canvas.width = nextWidth;
    canvas.height = nextHeight;
    canvas.getContext("2d")?.setTransform(ratio, 0, 0, ratio, 0, 0);
    redraw();
  };

  const normalizeClientPoint = (clientX: number, clientY: number, pressure = 1): PointerEventData | null => {
    const bounds = canvasRef.current?.getBoundingClientRect();
    if (!bounds || bounds.width === 0 || bounds.height === 0) return null;
    return {
      x: Math.min(1, Math.max(0, (clientX - bounds.left) / bounds.width)),
      y: Math.min(1, Math.max(0, (clientY - bounds.top) / bounds.height)),
      pressure,
      color,
      size,
      tool,
    };
  };

  const normalize = (event: PointerEvent<HTMLCanvasElement>) => normalizeClientPoint(event.clientX, event.clientY, event.pressure || 1);

  const beginStroke = (point: PointerEventData) => {
    drawingRef.current = true;
    pathRef.current = [point];
    onStrokeStart?.(point);
  };

  const extendStroke = (point: PointerEventData) => {
    const previous = pathRef.current.at(-1);
    if (!previous) return;
    pathRef.current.push(point);
    const segment = [previous, point];
    drawPoints(segment, false);
    onStrokePoints?.(segment);
  };

  const finishStroke = () => {
    if (!drawingRef.current) return;
    drawingRef.current = false;
    activePointerIdRef.current = null;
    activeTouchIdRef.current = null;
    const stroke = [...pathRef.current];
    pathRef.current = [];
    if (stroke.length < 2) return;
    historyRef.current.push(stroke);
    setHistoryVersion((value) => value + 1);
    onStrokeEnd?.(stroke);
  };

  const pointerDown = (event: PointerEvent<HTMLCanvasElement>) => {
    if (readonly || (event.pointerType === "touch" && touchInputRef.current)) return;
    event.preventDefault();
    event.stopPropagation();
    const point = normalize(event);
    if (!point) return;
    activePointerIdRef.current = event.pointerId;
    try {
      event.currentTarget.setPointerCapture(event.pointerId);
    } catch {
      // Drawing must still work on browsers that do not support pointer capture.
    }
    beginStroke(point);
  };

  const pointerMove = (event: PointerEvent<HTMLCanvasElement>) => {
    if (readonly || !drawingRef.current || (event.pointerType === "touch" && touchInputRef.current)) return;
    if (activePointerIdRef.current !== null && event.pointerId !== activePointerIdRef.current) return;
    event.preventDefault();
    event.stopPropagation();
    const point = normalize(event);
    if (!point) return;
    extendStroke(point);
  };

  const pointerUp = (event: PointerEvent<HTMLCanvasElement>) => {
    if (!drawingRef.current || (event.pointerType === "touch" && touchInputRef.current)) return;
    if (activePointerIdRef.current !== null && event.pointerId !== activePointerIdRef.current) return;
    event.preventDefault();
    event.stopPropagation();
    try {
      if (event.currentTarget.hasPointerCapture(event.pointerId)) event.currentTarget.releasePointerCapture(event.pointerId);
    } catch {
      // A lost capture should not prevent committing the completed stroke.
    }
    finishStroke();
  };

  const touchStart = (event: ReactTouchEvent<HTMLCanvasElement>) => {
    if (readonly) return;
    const touch = event.changedTouches[0];
    if (!touch) return;
    event.preventDefault();
    event.stopPropagation();
    touchInputRef.current = true;
    if (drawingRef.current) {
      // On WebKit the PointerEvent can arrive just before touchstart. Adopt
      // that already-started stroke instead of leaving the touch stream with
      // no active identifier.
      activeTouchIdRef.current = touch.identifier;
      activePointerIdRef.current = null;
      return;
    }
    const point = normalizeClientPoint(touch.clientX, touch.clientY);
    if (!point) return;
    activeTouchIdRef.current = touch.identifier;
    beginStroke(point);
  };

  const touchMove = (event: ReactTouchEvent<HTMLCanvasElement>) => {
    if (readonly || !drawingRef.current || !touchInputRef.current) return;
    const activeId = activeTouchIdRef.current;
    const touch = Array.from(event.touches).find((item) => item.identifier === activeId);
    if (!touch) return;
    event.preventDefault();
    event.stopPropagation();
    const point = normalizeClientPoint(touch.clientX, touch.clientY);
    if (!point) return;
    extendStroke(point);
  };

  const touchEnd = (event: ReactTouchEvent<HTMLCanvasElement>) => {
    if (!drawingRef.current || !touchInputRef.current) return;
    const activeId = activeTouchIdRef.current;
    const ended = Array.from(event.changedTouches).some((item) => item.identifier === activeId);
    if (!ended) return;
    event.preventDefault();
    event.stopPropagation();
    finishStroke();
    touchInputRef.current = false;
  };

  const clear = () => {
    if (readonly) return;
    historyRef.current = [];
    redraw();
    setHistoryVersion((value) => value + 1);
    onClear();
  };

  const undo = () => {
    if (readonly || historyRef.current.length === 0) return;
    historyRef.current = historyRef.current.slice(0, -1);
    redraw();
    setHistoryVersion((value) => value + 1);
    onUndo();
  };

  useImperativeHandle(ref, () => ({
    drawPoints,
    commitStroke(points) {
      historyRef.current.push([...points]);
      pendingRemoteStrokeRef.current = [];
      // Remote points may have been painted before a ResizeObserver reset the
      // backing buffer. Replaying the canonical history on commit makes the
      // completed stroke durable across that ordering race.
      redraw();
      setHistoryVersion((value) => value + 1);
    },
    clearCanvas() {
      historyRef.current = [];
      pendingRemoteStrokeRef.current = [];
      redraw();
      setHistoryVersion((value) => value + 1);
    },
    undoStroke() {
      historyRef.current = historyRef.current.slice(0, -1);
      pendingRemoteStrokeRef.current = [];
      redraw();
      setHistoryVersion((value) => value + 1);
    },
    getHistory: () => historyRef.current.map((stroke) => [...stroke]),
    setHistory(history) {
      historyRef.current = history.map((stroke) => [...stroke]);
      pendingRemoteStrokeRef.current = [];
      redraw();
      setHistoryVersion((value) => value + 1);
    },
  }));

  useEffect(() => {
    setColor(brushColor);
    setSize(initialSize);
  }, [brushColor, initialSize]);

  useEffect(() => {
    resize();
    const viewport = viewportRef.current;
    if (!viewport) return;
    const observer = new ResizeObserver(resize);
    observer.observe(viewport);
    return () => observer.disconnect();
  }, []);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const preventViewportScroll = (event: TouchEvent) => {
      if (drawingRef.current) event.preventDefault();
    };
    canvas.addEventListener("touchmove", preventViewportScroll, { passive: false });
    return () => canvas.removeEventListener("touchmove", preventViewportScroll);
  }, []);

  return (
    <section className="canvas-shell">
      {!readonly ? (
        <div className="canvas-toolbar">
          <button className={`tool-button icon-tool ${tool === "pen" ? "active" : ""}`} type="button" aria-label={toolLabels.pen} title={toolLabels.pen} onClick={() => setTool("pen")}><PenLine aria-hidden="true" /></button>
          <button className={`tool-button icon-tool ${tool === "brush" ? "active" : ""}`} type="button" aria-label={toolLabels.brush} title={toolLabels.brush} onClick={() => setTool("brush")}><Brush aria-hidden="true" /></button>
          <button className={`tool-button icon-tool ${tool === "eraser" ? "active" : ""}`} type="button" aria-label={toolLabels.eraser} title={toolLabels.eraser} onClick={() => setTool("eraser")}><Eraser aria-hidden="true" /></button>
          <div className="color-palette">
            {palette.map((item, index) => <button key={item} type="button" data-color={item} aria-label={`${toolLabels.colorLabel}: ${toolLabels.colorNames?.[index] ?? item}`} aria-pressed={color === item} className={`color-swatch ${color === item ? "active" : ""}`} style={{ "--swatch-color": item } as CSSProperties} onClick={() => setColor(item)} />)}
          </div>
          <label className="brush-range" aria-label={`${toolLabels.sizeLabel}: ${size}`}><span>{toolLabels.sizeLabel}</span><input aria-label={toolLabels.sizeLabel} type="range" min={2} max={20} value={size} onChange={(event) => setSize(Number(event.target.value))} /></label>
          <button className="tool-button icon-tool" type="button" aria-label={toolLabels.undo} title={toolLabels.undo} onClick={undo} disabled={historyVersion === 0}><Undo2 aria-hidden="true" /></button>
          <button className="tool-button icon-tool" type="button" aria-label={toolLabels.clear} title={toolLabels.clear} onClick={clear}><Trash2 aria-hidden="true" /></button>
        </div>
      ) : null}
      <div ref={viewportRef} data-testid="sketch-canvas-viewport" style={{ gridRow: 2, width: "100%", height: "100%", display: "flex", alignItems: "center", justifyContent: "center", minWidth: 0, minHeight: 0, overflow: "hidden" }}>
        <canvas
          ref={canvasRef}
          data-testid="sketch-canvas"
          className="sketch-canvas"
          style={{ flex: "none", touchAction: "none", WebkitUserSelect: "none", userSelect: "none" }}
          onPointerDown={pointerDown}
          onPointerMove={pointerMove}
          onPointerUp={pointerUp}
          onPointerCancel={pointerUp}
          onTouchStart={touchStart}
          onTouchMove={touchMove}
          onTouchEnd={touchEnd}
          onTouchCancel={touchEnd}
          onContextMenu={(event) => event.preventDefault()}
        />
      </div>
    </section>
  );
});

SketchCanvas.displayName = "SketchCanvas";
