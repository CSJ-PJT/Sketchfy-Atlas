import { ArrowLeft, Construction } from "lucide-react";
import { Link } from "react-router-dom";
import { useI18n } from "../../lib/i18n";
import type { AppLanguage } from "../../utils/language";

type MaintainedMode = "korean_learning" | "korean_challenge";

type MaintenanceCopy = {
  title: string;
  eyebrow: string;
  message: string;
  back: string;
};

const COPY: Record<AppLanguage, Record<MaintainedMode, MaintenanceCopy>> = {
  ko: {
    korean_learning: { title: "한국어 학습 개편 중", eyebrow: "학습 콘텐츠 검수", message: "뜻·예문·복습 기록을 검수된 학습 세션으로 다시 만들고 있습니다. 잘못된 문제를 공개하지 않기 위해 잠시 이용을 중단했습니다.", back: "로비로 이동" },
    korean_challenge: { title: "한국어 도전 개편 중", eyebrow: "문제 품질 검수", message: "도전 문제는 검수된 학습 데이터가 준비된 뒤 다시 공개됩니다. 현재는 클래식 그림 퀴즈를 이용해 주세요.", back: "로비로 이동" },
  },
  en: {
    korean_learning: { title: "Korean Learning is being rebuilt", eyebrow: "Content review", message: "We are rebuilding it around reviewed meanings, examples, and lasting review records. Access is paused rather than showing unreliable exercises.", back: "Back to lobby" },
    korean_challenge: { title: "Korean Challenge is being rebuilt", eyebrow: "Question quality review", message: "Challenge will return after its reviewed learning data is ready. Classic drawing quiz remains available now.", back: "Back to lobby" },
  },
  ja: {
    korean_learning: { title: "韓国語学習を改修中です", eyebrow: "学習コンテンツの確認", message: "意味・例文・復習記録を確認済みの学習セッションとして作り直しています。不正確な問題を表示しないため、現在は一時停止しています。", back: "ロビーへ戻る" },
    korean_challenge: { title: "韓国語チャレンジを改修中です", eyebrow: "問題品質の確認", message: "確認済みの学習データが整い次第、チャレンジを再公開します。現在はクラシックお絵かきクイズをご利用ください。", back: "ロビーへ戻る" },
  },
  "zh-CN": {
    korean_learning: { title: "韩语学习正在重构", eyebrow: "内容审核", message: "我们正在以经过审核的释义、例句和长期复习记录重新构建课程。为避免展示不可靠练习，暂时停止访问。", back: "返回大厅" },
    korean_challenge: { title: "韩语挑战正在重构", eyebrow: "题目质量审核", message: "审核后的学习数据准备完成后将重新开放挑战。现在可使用经典你画我猜。", back: "返回大厅" },
  },
  es: {
    korean_learning: { title: "Estamos renovando Coreano", eyebrow: "Revisión de contenido", message: "Estamos reconstruyendo las sesiones con significados, ejemplos y repasos verificados. El acceso se pausa para no mostrar ejercicios poco fiables.", back: "Volver al vestíbulo" },
    korean_challenge: { title: "Estamos renovando el desafío coreano", eyebrow: "Revisión de calidad", message: "El desafío volverá cuando estén listos los datos de aprendizaje revisados. Por ahora puedes jugar al dibujo clásico.", back: "Volver al vestíbulo" },
  },
};

export function getMaintenanceCopy(language: AppLanguage, mode: MaintainedMode) {
  return COPY[language][mode];
}

export function ModeMaintenancePage({ mode }: { mode: MaintainedMode }) {
  const { language } = useI18n();
  const copy = getMaintenanceCopy(language, mode);
  return <main className="independent-mode-page mode-maintenance-page" data-testid={`${mode}-maintenance`}>
    <section className="mode-maintenance-card" role="status">
      <Construction aria-hidden="true" size={34} />
      <span>{copy.eyebrow}</span>
      <h1>{copy.title}</h1>
      <p>{copy.message}</p>
      <Link className="btn btn-primary" to="/lobby"><ArrowLeft size={17} />{copy.back}</Link>
    </section>
  </main>;
}
