import { CheckCircle2, ChevronDown, MessageCircle, Send, Sparkles, XCircle } from "lucide-react";
import { type FormEvent, useEffect, useMemo, useRef, useState } from "react";

import { Avatar } from "../game/Avatar";
import type { ChatMessage, RoomMember, RoomProfile } from "../../types/domain";

type ChatTab = "chat" | "answer";
type ChatVariant = "waiting" | "game";

type ChatPanelProps = {
  answerFeedback?: { id?: number; kind: "correct" | "wrong"; text: string } | null;
  answerDisabled?: boolean;
  answerContextId?: string | null;
  answerPlaceholder: string;
  busy?: boolean;
  currentDrawerId?: string | null;
  currentUserId?: string;
  correctScore?: { roundId: string; userId: string; scoreDelta: number } | null;
  formatMessage: (message: ChatMessage) => string;
  hostId?: string | null;
  language: string;
  members: Pick<RoomMember, "user_id" | "team_key">[];
  messageTestId?: string;
  messages: ChatMessage[];
  onSendChat: (content: string) => Promise<void>;
  onSubmitAnswer?: (content: string) => Promise<void>;
  preferAnswerTab?: boolean;
  profiles: Record<string, RoomProfile>;
  showAnswerTab?: boolean;
  t: (key: string) => string;
  variant: ChatVariant;
};

type MessageKind = "chat" | "guess" | "correct" | "system";

function messageKind(message: ChatMessage): MessageKind {
  if (message.type === "correct" || message.content === "BOT_CORRECT") return "correct";
  if (message.type === "system" || message.type === "join" || message.type === "leave" || !message.user_id) return "system";
  if (message.type === "guess") return "guess";
  return "chat";
}

function formatMessageTime(value: string, language: string) {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "";
  const now = new Date();
  const sameDay = date.getFullYear() === now.getFullYear()
    && date.getMonth() === now.getMonth()
    && date.getDate() === now.getDate();
  return new Intl.DateTimeFormat(language, sameDay
    ? { hour: "2-digit", minute: "2-digit" }
    : { month: "short", day: "numeric", hour: "2-digit", minute: "2-digit" }).format(date);
}

function isSameSpeaker(previous: ChatMessage | undefined, current: ChatMessage) {
  return Boolean(
    previous
    && previous.user_id
    && previous.user_id === current.user_id
    && messageKind(previous) === messageKind(current)
    && messageKind(current) !== "system"
    && messageKind(current) !== "correct",
  );
}

export function ChatPanel({
  answerFeedback = null,
  answerDisabled = false,
  answerContextId = null,
  answerPlaceholder,
  busy = false,
  currentDrawerId,
  currentUserId,
  correctScore = null,
  formatMessage,
  hostId,
  language,
  members,
  messageTestId,
  messages,
  onSendChat,
  onSubmitAnswer,
  preferAnswerTab = false,
  profiles,
  showAnswerTab = false,
  t,
  variant,
}: ChatPanelProps) {
  const [activeTab, setActiveTab] = useState<ChatTab>(() => preferAnswerTab ? "answer" : "chat");
  const [draft, setDraft] = useState("");
  const [newMessageCount, setNewMessageCount] = useState(0);
  const listRef = useRef<HTMLDivElement>(null);
  const nearBottomRef = useRef(true);
  const messageCountRef = useRef(messages.length);

  useEffect(() => {
    if (!showAnswerTab && activeTab !== "chat") setActiveTab("chat");
  }, [activeTab, showAnswerTab]);

  // A Guesser should land in the scored answer composer at the beginning of
  // every round. They can still deliberately switch to the chat tab.
  useEffect(() => {
    if (showAnswerTab && preferAnswerTab) setActiveTab("answer");
  }, [answerContextId, preferAnswerTab, showAnswerTab]);

  const scrollToLatest = (behavior: ScrollBehavior = "smooth") => {
    const list = listRef.current;
    if (!list) return;
    if (typeof list.scrollTo === "function") {
      list.scrollTo({ top: list.scrollHeight, behavior });
    } else {
      list.scrollTop = list.scrollHeight;
    }
    nearBottomRef.current = true;
    setNewMessageCount(0);
  };

  useEffect(() => {
    const previousCount = messageCountRef.current;
    const added = messages.length - previousCount;
    messageCountRef.current = messages.length;
    if (added <= 0) return;
    const latest = messages.at(-1);
    const list = listRef.current;
    const isActuallyNearBottom = !list || list.scrollHeight - list.scrollTop - list.clientHeight <= 80;
    nearBottomRef.current = isActuallyNearBottom;
    if (isActuallyNearBottom || latest?.user_id === currentUserId) {
      window.requestAnimationFrame(() => scrollToLatest("auto"));
      return;
    }
    setNewMessageCount((count) => count + added);
  }, [currentUserId, messages]);

  const participantByUserId = useMemo(
    () => new Map(members.map((member) => [member.user_id, member])),
    [members],
  );

  const onScroll = () => {
    const list = listRef.current;
    if (!list) return;
    const nearBottom = list.scrollHeight - list.scrollTop - list.clientHeight <= 80;
    nearBottomRef.current = nearBottom;
    if (nearBottom) setNewMessageCount(0);
  };

  const submit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const content = draft.trim();
    if (!content || busy) return;
    if (activeTab === "answer" && onSubmitAnswer) {
      await onSubmitAnswer(content);
    } else {
      await onSendChat(content);
    }
    setDraft("");
    window.requestAnimationFrame(() => scrollToLatest());
  };

  const answerMode = showAnswerTab && activeTab === "answer";
  const composerDisabled = busy || (answerMode && answerDisabled);
  const panelLabel = variant === "waiting" ? t("chat") : answerMode ? t("submitGuess") : t("chat");

  return (
    <section className={`chat-panel chat-panel--${variant} ${variant === "game" ? "game-chat" : "room-chat"}`} aria-label={panelLabel}>
      <header className="chat-panel__header">
        <div className="chat-panel__heading"><MessageCircle size={18} aria-hidden="true" /><strong>{t("chat")}</strong></div>
        {showAnswerTab ? (
          <div className="chat-tabs" role="tablist" aria-label={t("chat")}>
            <button className={activeTab === "chat" ? "active" : ""} type="button" role="tab" aria-selected={activeTab === "chat"} onClick={() => setActiveTab("chat")}>{t("chat")}</button>
            <button className={activeTab === "answer" ? "active" : ""} type="button" role="tab" aria-selected={activeTab === "answer"} onClick={() => setActiveTab("answer")}>{t("submitGuess")}</button>
          </div>
        ) : null}
      </header>

      <div className="chat-panel__messages-wrap">
        <div className="chat-message-list" data-testid={messageTestId} ref={listRef} role="log" aria-label={t("chat")} onScroll={onScroll}>
          {messages.length === 0 ? <p className="chat-empty-state">{t("chatEmpty")}</p> : messages.map((message, index) => {
            const kind = messageKind(message);
            const own = Boolean(message.user_id && message.user_id === currentUserId);
            const grouped = isSameSpeaker(messages[index - 1], message);
            const profile = message.user_id ? profiles[message.user_id] : undefined;
            const participant = message.user_id ? participantByUserId.get(message.user_id) : undefined;
            const nickname = profile?.nickname ?? t("system");
            const role = message.user_id === currentDrawerId
              ? t("drawer")
              : message.user_id ? t("guesser") : null;
            const team = participant?.team_key ? t(participant.team_key === "red" ? "teamRed" : "teamBlue") : null;
            const text = formatMessage(message);
            const isSystem = kind === "system";
            const isCorrect = kind === "correct";
            const scoreDelta = isCorrect
              ? message.score_delta ?? (correctScore?.roundId === message.round_id && correctScore.userId === message.user_id ? correctScore.scoreDelta : null)
              : null;

            if (isSystem) {
              return <div className="chat-system-row" data-message-code={message.content} key={message.id} aria-live="polite"><span>{text}</span></div>;
            }

            return (
              <article className={`chat-message-row chat-message-row--${kind} ${own ? "is-own" : "is-other"} ${grouped ? "is-grouped" : ""}`} data-message-code={message.content} key={message.id}>
                {!own && !isCorrect ? <div className="chat-message-avatar">{grouped ? null : <Avatar seed={profile?.avatar_seed ?? message.user_id ?? "system"} size={32} label={nickname.slice(0, 2)} />}</div> : null}
                <div className="chat-message-content">
                  {!grouped ? <div className="chat-message-meta"><strong>{nickname}</strong>{role ? <small className="chat-role-badge">{role}</small> : null}{message.user_id === hostId ? <small className="chat-role-badge">{t("host")}</small> : null}{team ? <small className="chat-role-badge chat-role-badge--team">{team}</small> : null}<time dateTime={message.created_at}>{formatMessageTime(message.created_at, language)}</time></div> : null}
                  {kind === "guess" ? <small className="chat-guess-badge">{t("guess")}</small> : null}
                  <div className="chat-bubble">
                    {isCorrect ? <span className="chat-correct-title"><CheckCircle2 size={17} aria-hidden="true" />{t("correct")}</span> : null}
                    <span>{text}</span>
                    {scoreDelta !== null && scoreDelta > 0 ? <small className="chat-correct-score">{t("score")} +{scoreDelta}</small> : null}
                  </div>
                </div>
              </article>
            );
          })}
        </div>
        {newMessageCount > 0 ? <button className="chat-new-message-indicator" type="button" onClick={() => scrollToLatest()}><Sparkles size={15} aria-hidden="true" />{t("newMessages").replace("{count}", String(newMessageCount))}<ChevronDown size={15} aria-hidden="true" /></button> : null}
      </div>

      <form className="chat-composer" onSubmit={submit}>
        {answerMode && answerFeedback ? (
          <div
            key={answerFeedback.id ?? `${answerFeedback.kind}-${answerFeedback.text}`}
            className={`answer-feedback answer-feedback--${answerFeedback.kind}`}
            data-testid="answer-feedback"
            data-feedback-kind={answerFeedback.kind}
            role="status"
            aria-live="polite"
          >
            {answerFeedback.kind === "correct" ? <CheckCircle2 size={16} aria-hidden="true" /> : <XCircle size={16} aria-hidden="true" />}
            <strong>{answerFeedback.text}</strong>
          </div>
        ) : null}
        <label className="sr-only" htmlFor={`chat-composer-${variant}`}>{panelLabel}</label>
        <input id={`chat-composer-${variant}`} className="input" value={draft} maxLength={240} disabled={composerDisabled} onChange={(event) => setDraft(event.target.value)} placeholder={answerMode ? answerPlaceholder : t("chatPlaceholder")} />
        <button className="btn btn-primary" type="submit" disabled={composerDisabled || !draft.trim()} aria-label={answerMode ? t("submitGuess") : t("send")}><Send size={18} aria-hidden="true" /></button>
      </form>
    </section>
  );
}
