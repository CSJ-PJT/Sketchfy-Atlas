import { BookOpen, Brain, ChevronRight, Headphones, ListChecks, Timer } from "lucide-react";
import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { useAuth } from "../../hooks/authContext";
import { getLearningProgress, getLearningReviewQueue } from "../../lib/supabase/api";
import { useI18n } from "../../lib/i18n";
import type { LearningReviewWord } from "../../types/domain";
import { getAtlasCopy } from "../atlas/atlasCopy";
import { AtlasPageHeader, ModeCard } from "../atlas/AtlasPageParts";
import { trackProductEvent } from "../atlas/analytics";
import { MODE_REGISTRY } from "../modes/modeRegistry";

export function LearnCenterPage() {
  const { language } = useI18n(); const { profile } = useAuth(); const c = (key: string) => getAtlasCopy(language, key);
  const [review, setReview] = useState<LearningReviewWord[]>([]); const [progress, setProgress] = useState<{ learned_count: number; mastered_count: number; review_due_count: number } | null>(null);
  useEffect(() => { trackProductEvent("learn_view"); void Promise.all([getLearningProgress(), getLearningReviewQueue(profile?.native_language as typeof language ?? language, 6)]).then(([p, r]) => { if (p.data?.[0]) setProgress(p.data[0]); if (r.data) setReview(r.data); }); }, [language, profile?.native_language]);
  return <div className="atlas-page"><AtlasPageHeader eyebrow="LEARN" title={c("learn")} description={c("learnDescription")} action={<Link className="btn btn-primary" to="/learning"><Timer size={17} />{c("fiveMinute")}</Link>} />
    <section className="atlas-learning-overview"><article><BookOpen /><strong>{progress?.learned_count ?? 0}</strong><span>{c("learn")}</span></article><article><Brain /><strong>{progress?.mastered_count ?? 0}</strong><span>{c("collection")}</span></article><article><ListChecks /><strong>{progress?.review_due_count ?? review.length}</strong><span>{c("reviewDue")}</span></article></section>
    <section className="atlas-section"><div className="atlas-mode-grid"><ModeCard mode={MODE_REGISTRY.korean_learning} onSelect={() => trackProductEvent("mode_selected", { mode: "korean_learning" })} /><ModeCard mode={MODE_REGISTRY.korean_challenge} /><Link className="atlas-daily-card" to="/listen"><Headphones /><span>Listening Sprint</span><strong>60s</strong></Link></div></section>
    <section className="atlas-section atlas-review-queue"><AtlasPageHeader title={c("reviewDue")} description={review.length ? `${review.length}` : c("noReviews")} />{review.length ? <div className="atlas-review-list">{review.map((word) => <Link key={word.word_id} to="/learning"><span>{word.word_ko}</span><small>{word.support_meaning}</small><ChevronRight size={17} /></Link>)}</div> : <div className="atlas-empty-state"><p>{c("noReviews")}</p><Link className="btn btn-secondary" to="/learning">{c("fiveMinute")}</Link></div>}</section>
  </div>;
}
