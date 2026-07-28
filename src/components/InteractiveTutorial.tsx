import { BookOpen, DoorOpen, Paintbrush, Send, X } from "lucide-react";
import { useRef, useState } from "react";
import { Link } from "react-router-dom";
import { SketchCanvas, type SketchCanvasHandle } from "../features/canvas/SketchCanvas";
import { useAuth } from "../hooks/authContext";
import { useI18n } from "../lib/i18n";

const steps = [
  { title: "tutorialCreateRoom", body: "tutorialCreateRoomBody", Icon: DoorOpen },
  { title: "tutorialWord", body: "tutorialWordBody", Icon: Paintbrush },
  { title: "tutorialGuess", body: "tutorialGuessBody", Icon: Send },
  { title: "tutorialLearning", body: "tutorialLearningBody", Icon: BookOpen },
] as const;

export function InteractiveTutorial() {
  const { t } = useI18n();
  const { state } = useAuth();
  const [open, setOpen] = useState(false);
  const [step, setStep] = useState(0);
  const canvas = useRef<SketchCanvasHandle>(null);

  const show = (index: number) => {
    setStep(index);
    setOpen(true);
  };

  return (
    <>
      <div className="recovery-howto">
        {steps.map(({ title, Icon }, index) => (
          <button type="button" key={title} onClick={() => show(index)}>
            <strong>{index + 1}</strong><Icon /><span>{t(title)}</span>
          </button>
        ))}
      </div>
      {open ? (
        <div className="tutorial-backdrop" role="presentation" onMouseDown={() => setOpen(false)}>
          <section className="tutorial-sheet card" role="dialog" aria-modal="true" aria-labelledby="tutorial-title" onMouseDown={(event) => event.stopPropagation()}>
            <header>
              <div>
                <span className="eyebrow">{t("tutorialStep").replace("{current}", String(step + 1)).replace("{total}", String(steps.length))}</span>
                <h2 id="tutorial-title">{t(steps[step].title)}</h2>
              </div>
              <button type="button" aria-label={t("close")} onClick={() => setOpen(false)}><X /></button>
            </header>
            <p>{t(steps[step].body)}</p>
            <div className="tutorial-demo">
              {step === 0 ? (
                <div className="tutorial-room-demo">
                  <span>{t("publicRoom")}</span><span>2–8 {t("people")}</span><span>2 {t("rounds")}</span><span>60{t("secondsShort")}</span>
                </div>
              ) : null}
              {step === 1 ? <div className="tutorial-word-demo"><small>{t("practiceWord")}</small><strong>고추</strong><span>gochu · ㄱㅊ</span></div> : null}
              {step === 2 ? <div className="tutorial-guess-demo"><input className="input" readOnly value={t("answerInKorean")} /><button className="btn btn-primary" type="button">{t("submitGuess")}</button></div> : null}
              {step === 3 ? <div className="tutorial-learning-demo"><strong>고추</strong><span>gochu</span><p>{t("translationHint")}: chili pepper</p></div> : null}
            </div>
            <div className="tutorial-canvas">
              <SketchCanvas
                ref={canvas}
                readonly={false}
                brushColor="#111827"
                brushSize={4}
                toolLabels={{ pen: t("pen"), brush: t("brush"), eraser: t("eraser"), clear: t("clear"), undo: t("undo"), sizeLabel: t("size"), colorLabel: t("color"), colorNames: t("colorNames").split("|") }}
                onUndo={() => {}}
                onClear={() => {}}
              />
            </div>
            <footer>
              <button className="btn" type="button" disabled={step === 0} onClick={() => setStep((value) => Math.max(0, value - 1))}>{t("previous")}</button>
              {step < steps.length - 1 ? <button className="btn btn-primary" type="button" onClick={() => setStep((value) => value + 1)}>{t("next")}</button> : null}
              {state === "ready" ? <Link className="btn btn-coral" to="/practice" onClick={() => setOpen(false)}>{t("startSoloPractice")}</Link> : <Link className="btn btn-coral" to="/login" onClick={() => setOpen(false)}>{t("loginToPlay")}</Link>}
            </footer>
          </section>
        </div>
      ) : null}
    </>
  );
}
