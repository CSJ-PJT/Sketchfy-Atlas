import { Pause, Play, RotateCcw } from "lucide-react";
import { useEffect, useMemo, useRef, useState } from "react";
import type { PointerEventData } from "../../types/domain";
import type { ReplayPayload } from "./replayProtocol";

type Props = { replay: ReplayPayload; emptyLabel: string };
function paint(context: CanvasRenderingContext2D, canvas: HTMLCanvasElement, points: PointerEventData[]) {
  if (points.length < 2) return;
  const first = points[0];
  context.globalCompositeOperation = first.tool === "eraser" ? "destination-out" : "source-over";
  context.globalAlpha = first.tool === "brush" ? .82 : 1;
  context.strokeStyle = first.color;
  context.lineWidth = first.tool === "brush" ? first.size * 1.6 : first.size;
  context.lineCap = "round"; context.lineJoin = "round"; context.beginPath();
  context.moveTo(first.x * canvas.width, first.y * canvas.height);
  points.slice(1).forEach((point) => context.lineTo(point.x * canvas.width, point.y * canvas.height));
  context.stroke();
}
export function StrokeReplayPlayer({ replay, emptyLabel }: Props) {
  const canvasRef = useRef<HTMLCanvasElement>(null); const timerRef = useRef<number | null>(null);
  const [index, setIndex] = useState(0); const [playing, setPlaying] = useState(false); const [speed, setSpeed] = useState(.5);
  const commands = useMemo(() => replay.commands, [replay]);
  const render = (upto: number) => { const canvas = canvasRef.current; const context = canvas?.getContext("2d"); if (!canvas || !context) return; context.clearRect(0, 0, canvas.width, canvas.height); commands.slice(0, upto).forEach((command) => { if (command.type === "clear") context.clearRect(0, 0, canvas.width, canvas.height); if (command.type === "undo") return; if (command.type === "stroke") paint(context, canvas, command.points); }); };
  useEffect(() => { render(index); }, [index, commands]);
  useEffect(() => { if (!playing) return; timerRef.current = window.setInterval(() => setIndex((value) => value >= commands.length ? (setPlaying(false), value) : value + 1), Math.max(90, 420 / speed)); return () => { if (timerRef.current) window.clearInterval(timerRef.current); }; }, [playing, commands.length, speed]);
  if (!commands.length) return <p className="atlas-empty-copy">{emptyLabel}</p>;
  return <section className="replay-player" data-testid="stroke-replay-player"><canvas ref={canvasRef} width={replay.width} height={replay.height} aria-label="Stroke replay" /><div className="replay-controls"><button type="button" onClick={() => setPlaying((value) => !value)} aria-label={playing ? "Pause" : "Play"}>{playing ? <Pause /> : <Play />}</button><button type="button" onClick={() => { setPlaying(false); setIndex(0); }} aria-label="Restart"><RotateCcw /></button>{[.5, 1, 2].map((value) => <button type="button" className={speed === value ? "active" : ""} onClick={() => setSpeed(value)} key={value}>{value}×</button>)}<progress value={index} max={commands.length} /></div></section>;
}
