import type { AppLanguage } from "../../utils/language";

export type LearningCopy = {
  eyebrow: string;
  title: string;
  description: string;
  supportLanguage: string;
  chooseSupportLanguage: string;
  saveAndStart: string;
  homeGoal: string;
  homePlan: string;
  reviewWaiting: string;
  start: string;
  intro: string;
  meaning: string;
  syllables: string;
  typing: string;
  sentence: string;
  meaningPrompt: string;
  syllablePrompt: string;
  typingPrompt: string;
  sentencePrompt: string;
  category: string;
  syllableCount: string;
  initials: string;
  firstSyllable: string;
  hint: string;
  showAnswer: string;
  retry: string;
  correct: string;
  incorrect: string;
  check: string;
  next: string;
  introductionNext: string;
  noContent: string;
  completed: string;
  accuracy: string;
  remembered: string;
  review: string;
  reviewAt: string;
  back: string;
  loading: string;
  saveFailed: string;
  answerPlaceholder: string;
  koreanExample: string;
  localizedExample: string;
  romanization: string;
  reading: string;
  definition: string;
};

export const SUPPORT_LANGUAGE_LABELS: Record<AppLanguage, string> = {
  ko: "한국어 정의 모드",
  en: "English",
  ja: "日本語",
  "zh-CN": "简体中文",
  es: "Español",
};

const COPY: Record<AppLanguage, LearningCopy> = {
  ko: {
    eyebrow: "검수된 한국어 학습", title: "오늘의 5분 한국어", description: "뜻, 실제 예문, 한글 회상으로 단어를 익혀요.", supportLanguage: "학습 설명 언어", chooseSupportLanguage: "학습 설명 언어를 선택하세요", saveAndStart: "저장하고 학습 시작", homeGoal: "신규 단어 3개 · 복습 단어 최대 2개", homePlan: "평가 활동 7개 · 소개 단계는 점수에 포함되지 않아요.", reviewWaiting: "복습 대기", start: "5분 학습 시작", intro: "단어 소개", meaning: "뜻 선택", syllables: "음절 배열", typing: "한국어 입력", sentence: "문장 완성", meaningPrompt: "이 한국어 단어의 뜻을 고르세요.", syllablePrompt: "음절을 눌러 올바른 순서로 배열하세요.", typingPrompt: "뜻과 문맥을 보고 한국어로 입력하세요.", sentencePrompt: "문맥에 맞는 한국어 단어를 입력하세요.", category: "카테고리", syllableCount: "음절 수", initials: "초성", firstSyllable: "첫 음절", hint: "힌트", showAnswer: "정답 보기", retry: "다시 시도", correct: "정답이에요", incorrect: "다시 생각해 보세요", check: "확인", next: "다음", introductionNext: "이해했어요", noContent: "검수된 학습 콘텐츠를 준비 중입니다.", completed: "활동 완료", accuracy: "정확도", remembered: "기억한 단어", review: "다시 볼 단어", reviewAt: "다음 복습", back: "로비로 이동", loading: "학습 콘텐츠를 불러오는 중", saveFailed: "학습 결과를 저장하지 못했습니다. 다시 시도해 주세요.", answerPlaceholder: "한국어로 입력", koreanExample: "한국어 문맥", localizedExample: "뜻", romanization: "로마자", reading: "읽기", definition: "설명",
  },
  en: {
    eyebrow: "Reviewed Korean learning", title: "Five minutes of Korean", description: "Learn with meanings, real examples, and Korean recall.", supportLanguage: "Explanation language", chooseSupportLanguage: "Choose the language for learning explanations", saveAndStart: "Save and start", homeGoal: "3 new words · up to 2 review words", homePlan: "7 scored activities · introductions are not scored.", reviewWaiting: "Scheduled review", start: "Start 5-minute lesson", intro: "Word introduction", meaning: "Choose the meaning", syllables: "Arrange syllables", typing: "Type in Korean", sentence: "Complete the sentence", meaningPrompt: "Choose the meaning of this Korean word.", syllablePrompt: "Tap the syllables to arrange them in order.", typingPrompt: "Use the meaning and context to type the Korean word.", sentencePrompt: "Type the Korean word that completes this natural sentence.", category: "Category", syllableCount: "Syllables", initials: "Initial consonants", firstSyllable: "First syllable", hint: "Hint", showAnswer: "Show answer", retry: "Try again", correct: "Correct", incorrect: "Think again", check: "Check", next: "Next", introductionNext: "I understand", noContent: "Reviewed learning content is being prepared.", completed: "Activities completed", accuracy: "Accuracy", remembered: "Remembered words", review: "Words to review", reviewAt: "Next review", back: "Back to lobby", loading: "Loading reviewed lesson content", saveFailed: "Your lesson result could not be saved. Please try again.", answerPlaceholder: "Type in Korean", koreanExample: "Korean context", localizedExample: "Meaning", romanization: "Romanization", reading: "Reading", definition: "Definition",
  },
  ja: {
    eyebrow: "確認済み韓国語学習", title: "5分韓国語", description: "意味・自然な例文・韓国語の想起で単語を学びます。", supportLanguage: "学習説明の言語", chooseSupportLanguage: "学習説明に使う言語を選んでください", saveAndStart: "保存して学習を始める", homeGoal: "新しい単語3個・復習単語は最大2個", homePlan: "評価アクティビティ7個・紹介は採点されません。", reviewWaiting: "復習予定", start: "5分学習を始める", intro: "単語紹介", meaning: "意味を選ぶ", syllables: "音節を並べる", typing: "韓国語を入力", sentence: "文を完成する", meaningPrompt: "この韓国語の単語の意味を選んでください。", syllablePrompt: "音節をタップして正しい順番に並べてください。", typingPrompt: "意味と文脈を見て韓国語で入力してください。", sentencePrompt: "自然な文に合う韓国語の単語を入力してください。", category: "カテゴリー", syllableCount: "音節数", initials: "初声", firstSyllable: "最初の音節", hint: "ヒント", showAnswer: "答えを見る", retry: "もう一度", correct: "正解です", incorrect: "もう一度考えてみましょう", check: "確認", next: "次へ", introductionNext: "理解しました", noContent: "確認済みの学習コンテンツを準備中です。", completed: "完了アクティビティ", accuracy: "正確度", remembered: "覚えた単語", review: "もう一度見る単語", reviewAt: "次の復習", back: "ロビーへ戻る", loading: "確認済みの学習コンテンツを読み込み中", saveFailed: "学習結果を保存できませんでした。もう一度お試しください。", answerPlaceholder: "韓国語で入力", koreanExample: "韓国語の文脈", localizedExample: "意味", romanization: "ローマ字", reading: "読み", definition: "説明",
  },
  "zh-CN": {
    eyebrow: "已审核的韩语学习", title: "五分钟韩语", description: "通过释义、自然例句和韩语回忆学习单词。", supportLanguage: "学习说明语言", chooseSupportLanguage: "请选择学习说明所用的语言", saveAndStart: "保存并开始学习", homeGoal: "3 个新词 · 最多 2 个复习词", homePlan: "7 个计分活动 · 词汇介绍不计分。", reviewWaiting: "待复习", start: "开始五分钟学习", intro: "单词介绍", meaning: "选择释义", syllables: "排列音节", typing: "输入韩语", sentence: "完成句子", meaningPrompt: "请选择这个韩语单词的释义。", syllablePrompt: "点击音节，按正确顺序排列。", typingPrompt: "根据释义和语境输入韩语单词。", sentencePrompt: "输入能完成这个自然句子的韩语单词。", category: "类别", syllableCount: "音节数", initials: "初声", firstSyllable: "第一个音节", hint: "提示", showAnswer: "查看答案", retry: "再试一次", correct: "回答正确", incorrect: "再想一想", check: "确认", next: "下一步", introductionNext: "我明白了", noContent: "正在准备已审核的学习内容。", completed: "已完成活动", accuracy: "正确率", remembered: "记住的单词", review: "需要复习的单词", reviewAt: "下次复习", back: "返回大厅", loading: "正在加载已审核的学习内容", saveFailed: "无法保存学习结果，请重试。", answerPlaceholder: "输入韩语", koreanExample: "韩语语境", localizedExample: "释义", romanization: "罗马字", reading: "读音", definition: "说明",
  },
  es: {
    eyebrow: "Aprendizaje de coreano revisado", title: "Cinco minutos de coreano", description: "Aprende con significados, ejemplos naturales y recuerdo en coreano.", supportLanguage: "Idioma de las explicaciones", chooseSupportLanguage: "Elige el idioma de las explicaciones de aprendizaje", saveAndStart: "Guardar y empezar", homeGoal: "3 palabras nuevas · hasta 2 de repaso", homePlan: "7 actividades evaluadas · las introducciones no cuentan para la nota.", reviewWaiting: "Repaso programado", start: "Empezar 5 minutos", intro: "Presentación de palabra", meaning: "Elegir el significado", syllables: "Ordenar sílabas", typing: "Escribir en coreano", sentence: "Completar la frase", meaningPrompt: "Elige el significado de esta palabra coreana.", syllablePrompt: "Toca las sílabas para ordenarlas correctamente.", typingPrompt: "Usa el significado y el contexto para escribir la palabra en coreano.", sentencePrompt: "Escribe la palabra coreana que completa esta frase natural.", category: "Categoría", syllableCount: "Sílabas", initials: "Consonantes iniciales", firstSyllable: "Primera sílaba", hint: "Pista", showAnswer: "Ver respuesta", retry: "Intentar de nuevo", correct: "Correcto", incorrect: "Piénsalo otra vez", check: "Comprobar", next: "Siguiente", introductionNext: "Lo entiendo", noContent: "Estamos preparando contenido de aprendizaje revisado.", completed: "Actividades completadas", accuracy: "Precisión", remembered: "Palabras recordadas", review: "Palabras para repasar", reviewAt: "Próximo repaso", back: "Volver al vestíbulo", loading: "Cargando contenido de aprendizaje revisado", saveFailed: "No se pudo guardar el resultado de la lección. Inténtalo de nuevo.", answerPlaceholder: "Escribe en coreano", koreanExample: "Contexto coreano", localizedExample: "Significado", romanization: "Romanización", reading: "Lectura", definition: "Definición",
  },
};

export function getLearningCopy(language: AppLanguage) {
  return COPY[language];
}
