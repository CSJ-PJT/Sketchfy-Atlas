import type { AppLanguage } from "../../utils/language";

type ModeCopy = {
  common: {
    loading: string;
    loadError: string;
    leave: string;
    next: string;
    check: string;
    correct: string;
    tryAgain: string;
    dontKnow: string;
    continue: string;
    backToLobby: string;
  };
  learning: {
    eyebrow: string;
    title: string;
    description: string;
    target: string;
    newWords: string;
    reviewWords: string;
    start: string;
    progress: string;
    introduce: string;
    picture: string;
    meaning: string;
    syllables: string;
    typing: string;
    sentence: string;
    picturePrompt: string;
    meaningPrompt: string;
    syllablePrompt: string;
    typingPrompt: string;
    sentencePrompt: string;
    answerPlaceholder: string;
    hint: string;
    resultTitle: string;
    resultDescription: string;
    remembered: string;
    reviewAgain: string;
    directInput: string;
    localOnlyNotice: string;
  };
  challenge: {
    eyebrow: string;
    title: string;
    description: string;
    start: string;
    hearts: string;
    combo: string;
    time: string;
    initials: string;
    listening: string;
    particle: string;
    order: string;
    listeningPrompt: string;
    particlePrompt: string;
    orderPrompt: string;
    playAudio: string;
    resultTitle: string;
    accuracy: string;
    bestCombo: string;
    remainingTime: string;
    explanation: string;
  };
  team: {
    title: string;
    ready: string;
    description: string;
    relayExample: string;
  };
};

const MODE_COPY: Record<AppLanguage, ModeCopy> = {
  ko: {
    common: { loading: "학습 세션을 준비하고 있어요…", loadError: "학습 단어를 불러오지 못했어요. 잠시 후 다시 시도해 주세요.", leave: "학습 나가기", next: "다음", check: "정답 확인", correct: "정답이에요!", tryAgain: "다시 생각해 보세요.", dontKnow: "모르겠어요", continue: "계속 학습", backToLobby: "로비로 이동" },
    learning: { eyebrow: "개인 학습 · 약 5분", title: "오늘의 5분 한국어", description: "새 단어 3개와 복습 단어 2개를 그림, 뜻, 음절, 입력, 문장으로 익혀요.", target: "오늘의 목표", newWords: "새 단어 3개", reviewWords: "복습 단어 2개", start: "5분 학습 시작", progress: "활동", introduce: "단어 소개", picture: "그림 선택", meaning: "뜻 선택", syllables: "음절 배열", typing: "한국어 입력", sentence: "문장 완성", picturePrompt: "그림 단서에 맞는 한국어 단어를 고르세요.", meaningPrompt: "이 한국어 단어의 뜻을 고르세요.", syllablePrompt: "음절을 올바른 순서로 배열하세요.", typingPrompt: "한국어로 직접 입력해 보세요.", sentencePrompt: "빈칸에 들어갈 단어를 완성하세요.", answerPlaceholder: "한국어 단어를 입력", hint: "힌트", resultTitle: "오늘의 학습 결과", resultDescription: "힌트와 응답을 바탕으로 다음 복습 목록을 만들었어요.", remembered: "기억한 단어", reviewAgain: "다시 볼 단어", directInput: "직접 입력", localOnlyNotice: "알파에서는 이번 학습 결과를 이 기기 세션에만 반영합니다." },
    challenge: { eyebrow: "개인 퀴즈 · 시간 제한", title: "한국어 챌린지", description: "하트 3개로 초성, 듣기, 입력, 조사, 문장 순서를 연속으로 풀어 보세요.", start: "도전 시작", hearts: "하트", combo: "콤보", time: "남은 시간", initials: "초성 퀴즈", listening: "듣기 선택", particle: "조사 선택", order: "문장 순서", listeningPrompt: "들리는 한국어 단어를 고르세요.", particlePrompt: "자연스러운 조사 조합을 고르세요.", orderPrompt: "토큰을 올바른 문장 순서로 누르세요.", playAudio: "다시 듣기", resultTitle: "챌린지 결과", accuracy: "정확도", bestCombo: "최고 콤보", remainingTime: "남은 시간", explanation: "오답은 결과에서 다시 복습할 수 있어요." },
    team: { title: "팀 릴레이", ready: "준비 중", description: "4~8명이 그림, 음절 조립, 설명, 문장 완성을 이어 가는 협동 모드입니다.", relayExample: "예: 그리는 사람이 ‘시장’을 그리고, 팀원이 ‘시’ → ‘장’을 고른 뒤 마지막 팀원이 ‘저는 시장에 가요’를 완성합니다." },
  },
  en: {
    common: { loading: "Preparing your lesson…", loadError: "We could not load lesson words. Please try again shortly.", leave: "Leave lesson", next: "Next", check: "Check answer", correct: "Correct!", tryAgain: "Try once more.", dontKnow: "I don't know", continue: "Keep learning", backToLobby: "Back to lobby" },
    learning: { eyebrow: "Solo learning · about 5 min", title: "Today's 5-minute Korean", description: "Learn 3 new and 2 review words through pictures, meanings, syllables, typing, and sentences.", target: "Today's goal", newWords: "3 new words", reviewWords: "2 review words", start: "Start 5-minute lesson", progress: "Activity", introduce: "Introduce", picture: "Picture choice", meaning: "Meaning choice", syllables: "Build syllables", typing: "Type Korean", sentence: "Complete sentence", picturePrompt: "Choose the Korean word that matches the picture clue.", meaningPrompt: "Choose the meaning of this Korean word.", syllablePrompt: "Arrange the syllables in the right order.", typingPrompt: "Type the Korean word yourself.", sentencePrompt: "Complete the missing word in the sentence.", answerPlaceholder: "Type a Korean word", hint: "Hint", resultTitle: "Today's lesson result", resultDescription: "Your hints and responses create the next review list.", remembered: "Remembered words", reviewAgain: "Review again", directInput: "Direct typing", localOnlyNotice: "During alpha, this lesson result is kept only for this device session." },
    challenge: { eyebrow: "Solo quiz · timed", title: "Korean Challenge", description: "Use 3 hearts to solve initials, listening, typing, particles, and sentence order in a row.", start: "Start challenge", hearts: "Hearts", combo: "Combo", time: "Time left", initials: "Initial consonants", listening: "Listening", particle: "Choose particle", order: "Sentence order", listeningPrompt: "Choose the Korean word you hear.", particlePrompt: "Choose the natural particle combination.", orderPrompt: "Tap the tokens in the correct sentence order.", playAudio: "Play again", resultTitle: "Challenge result", accuracy: "Accuracy", bestCombo: "Best combo", remainingTime: "Time left", explanation: "Incorrect answers are available for review in the result." },
    team: { title: "Team Relay", ready: "Coming soon", description: "A 4–8 player cooperative mode that relays drawing, syllables, explanations, and sentence completion.", relayExample: "Example: the Drawer draws ‘market’; teammates pick ‘si’ → ‘jang’, then complete ‘I go to the market.’" },
  },
  ja: {
    common: { loading: "学習セッションを準備しています…", loadError: "学習単語を読み込めませんでした。少ししてからもう一度お試しください。", leave: "学習を終了", next: "次へ", check: "答えを確認", correct: "正解です！", tryAgain: "もう一度考えてみましょう。", dontKnow: "わからない", continue: "学習を続ける", backToLobby: "ロビーへ" },
    learning: { eyebrow: "個人学習 · 約5分", title: "今日の5分韓国語", description: "新しい単語3個と復習単語2個を、絵・意味・音節・入力・文で学びます。", target: "今日の目標", newWords: "新しい単語 3個", reviewWords: "復習単語 2個", start: "5分学習を始める", progress: "アクティビティ", introduce: "単語紹介", picture: "絵を選ぶ", meaning: "意味を選ぶ", syllables: "音節を並べる", typing: "韓国語を入力", sentence: "文を完成", picturePrompt: "絵の手がかりに合う韓国語を選んでください。", meaningPrompt: "この韓国語単語の意味を選んでください。", syllablePrompt: "音節を正しい順番に並べてください。", typingPrompt: "韓国語で直接入力してください。", sentencePrompt: "文の空欄に入る単語を完成させてください。", answerPlaceholder: "韓国語の単語を入力", hint: "ヒント", resultTitle: "今日の学習結果", resultDescription: "ヒントと回答をもとに次の復習リストを作成しました。", remembered: "覚えた単語", reviewAgain: "もう一度見る単語", directInput: "直接入力", localOnlyNotice: "アルファでは今回の学習結果をこの端末のセッションにのみ反映します。" },
    challenge: { eyebrow: "個人クイズ · 時間制限", title: "韓国語チャレンジ", description: "ハート3個で、初声・聞き取り・入力・助詞・文順を連続で解きましょう。", start: "チャレンジ開始", hearts: "ハート", combo: "コンボ", time: "残り時間", initials: "初声クイズ", listening: "聞き取り", particle: "助詞選択", order: "文順", listeningPrompt: "聞こえた韓国語の単語を選んでください。", particlePrompt: "自然な助詞の組み合わせを選んでください。", orderPrompt: "正しい文順でトークンを押してください。", playAudio: "もう一度聞く", resultTitle: "チャレンジ結果", accuracy: "正確度", bestCombo: "最高コンボ", remainingTime: "残り時間", explanation: "不正解は結果画面で復習できます。" },
    team: { title: "チームリレー", ready: "準備中", description: "4〜8人で絵、音節の組み立て、説明、文の完成をつなぐ協力モードです。", relayExample: "例: 描き手が「市場」を描き、仲間が「시」→「장」を選び、最後の仲間が「私は市場に行きます」を完成します。" },
  },
  "zh-CN": {
    common: { loading: "正在准备学习课程…", loadError: "无法加载学习单词，请稍后重试。", leave: "退出学习", next: "下一步", check: "检查答案", correct: "答对了！", tryAgain: "再想一想。", dontKnow: "我不知道", continue: "继续学习", backToLobby: "返回大厅" },
    learning: { eyebrow: "个人学习 · 约5分钟", title: "今日5分钟韩语", description: "通过图片、释义、音节、输入和句子学习3个新词与2个复习词。", target: "今日目标", newWords: "3个新词", reviewWords: "2个复习词", start: "开始5分钟学习", progress: "活动", introduce: "单词介绍", picture: "图片选择", meaning: "释义选择", syllables: "拼组音节", typing: "输入韩语", sentence: "完成句子", picturePrompt: "选择与图片线索相符的韩语单词。", meaningPrompt: "选择这个韩语单词的意思。", syllablePrompt: "将音节按正确顺序排列。", typingPrompt: "请直接输入韩语单词。", sentencePrompt: "完成句子中的空缺单词。", answerPlaceholder: "输入韩语单词", hint: "提示", resultTitle: "今日学习结果", resultDescription: "我们根据提示和回答生成了下次复习列表。", remembered: "记住的单词", reviewAgain: "再次复习", directInput: "直接输入", localOnlyNotice: "在 Alpha 阶段，本次学习结果仅保留在此设备会话中。" },
    challenge: { eyebrow: "个人测验 · 限时", title: "韩语挑战", description: "使用3颗爱心连续完成首音、听力、输入、助词和语序题。", start: "开始挑战", hearts: "爱心", combo: "连击", time: "剩余时间", initials: "首音测验", listening: "听力选择", particle: "助词选择", order: "句子排序", listeningPrompt: "选择你听到的韩语单词。", particlePrompt: "选择自然的助词组合。", orderPrompt: "按正确语序点击词块。", playAudio: "再听一次", resultTitle: "挑战结果", accuracy: "正确率", bestCombo: "最高连击", remainingTime: "剩余时间", explanation: "错误答案可在结果中复习。" },
    team: { title: "团队接力", ready: "即将推出", description: "4至8人协作完成绘画、音节拼组、说明和句子完成的模式。", relayExample: "示例：绘画者画“市场”，队友依次选择“시”→“장”，最后一位队友完成“我去市场”。" },
  },
  es: {
    common: { loading: "Preparando la lección…", loadError: "No pudimos cargar las palabras. Vuelve a intentarlo en un momento.", leave: "Salir de la lección", next: "Siguiente", check: "Comprobar", correct: "¡Correcto!", tryAgain: "Inténtalo otra vez.", dontKnow: "No lo sé", continue: "Seguir aprendiendo", backToLobby: "Volver al lobby" },
    learning: { eyebrow: "Aprendizaje individual · unos 5 min", title: "Coreano en 5 minutos", description: "Aprende 3 palabras nuevas y 2 de repaso con imágenes, significado, sílabas, escritura y oraciones.", target: "Meta de hoy", newWords: "3 palabras nuevas", reviewWords: "2 palabras de repaso", start: "Empezar lección de 5 min", progress: "Actividad", introduce: "Presentación", picture: "Elegir imagen", meaning: "Elegir significado", syllables: "Ordenar sílabas", typing: "Escribir coreano", sentence: "Completar oración", picturePrompt: "Elige la palabra coreana que coincide con la pista visual.", meaningPrompt: "Elige el significado de esta palabra coreana.", syllablePrompt: "Ordena las sílabas correctamente.", typingPrompt: "Escribe la palabra coreana.", sentencePrompt: "Completa la palabra que falta en la oración.", answerPlaceholder: "Escribe una palabra coreana", hint: "Pista", resultTitle: "Resultado de hoy", resultDescription: "Tus pistas y respuestas crean la próxima lista de repaso.", remembered: "Palabras recordadas", reviewAgain: "Repasar de nuevo", directInput: "Escritura directa", localOnlyNotice: "Durante la alfa, este resultado solo se guarda en la sesión de este dispositivo." },
    challenge: { eyebrow: "Cuestionario individual · con tiempo", title: "Desafío de coreano", description: "Usa 3 corazones para resolver iniciales, escucha, escritura, partículas y orden de oración seguidos.", start: "Empezar desafío", hearts: "Corazones", combo: "Combo", time: "Tiempo restante", initials: "Consonantes iniciales", listening: "Escucha", particle: "Elegir partícula", order: "Orden de oración", listeningPrompt: "Elige la palabra coreana que escuchas.", particlePrompt: "Elige la combinación natural de partícula.", orderPrompt: "Toca las fichas en el orden correcto de la oración.", playAudio: "Escuchar de nuevo", resultTitle: "Resultado del desafío", accuracy: "Precisión", bestCombo: "Mejor combo", remainingTime: "Tiempo restante", explanation: "Puedes repasar las respuestas incorrectas en el resultado." },
    team: { title: "Relevo por equipos", ready: "Próximamente", description: "Modo cooperativo para 4–8 personas que encadena dibujo, sílabas, explicaciones y oraciones.", relayExample: "Ejemplo: el dibujante dibuja ‘mercado’; el equipo elige ‘si’ → ‘jang’ y la última persona completa ‘Voy al mercado’." },
  },
};

export function getModeCopy(language: AppLanguage): ModeCopy {
  return MODE_COPY[language] ?? MODE_COPY.ko;
}
