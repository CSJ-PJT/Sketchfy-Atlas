import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

import { ChatPanel } from "../ChatPanel";
import type { ChatMessage, RoomProfile } from "../../../types/domain";

const messages: ChatMessage[] = [
  { id: 1, room_id: "room", round_id: null, user_id: "other", type: "chat", content: "hello", is_correct: false, created_at: "2026-07-29T10:15:00.000Z" },
  { id: 2, room_id: "room", round_id: "round", user_id: "me", type: "guess", content: "wrong", is_correct: false, created_at: "2026-07-29T10:16:00.000Z" },
  { id: 3, room_id: "room", round_id: "round", user_id: "me", type: "correct", content: "market", is_correct: true, created_at: "2026-07-29T10:17:00.000Z" },
  { id: 4, room_id: "room", round_id: "round", user_id: null, type: "system", content: "ROUND_STARTED", is_correct: false, created_at: "2026-07-29T10:18:00.000Z" },
];

const profiles: Record<string, RoomProfile> = {
  me: { id: "me", nickname: "Me", avatar_seed: "atlas", preferred_language: "ko" },
  other: { id: "other", nickname: "Other", avatar_seed: "momo", preferred_language: "ko" },
};

const labels: Record<string, string> = {
  chat: "Chat",
  submitGuess: "Answer",
  correct: "Correct!",
  drawer: "Drawer",
  guesser: "Guesser",
  host: "Host",
  guess: "Guess",
  score: "Score",
  system: "System",
  chatEmpty: "No messages yet.",
  send: "Send",
  chatPlaceholder: "Type a message.",
  newMessages: "{count} new messages",
  teamRed: "Red",
  teamBlue: "Blue",
};

describe("ChatPanel", () => {
  afterEach(cleanup);

  it("renders the complete transcript as user, guess, correct, and system bubbles", () => {
    const view = render(
      <ChatPanel
        answerPlaceholder="Answer in Korean."
        currentDrawerId="other"
        currentUserId="me"
        correctScore={{ roundId: "round", userId: "me", scoreDelta: 120 }}
        formatMessage={(message) => message.content === "ROUND_STARTED" ? "The round started." : message.content}
        hostId="other"
        language="ko"
        members={[{ user_id: "me", team_key: null }, { user_id: "other", team_key: null }]}
        messages={messages}
        onSendChat={async () => undefined}
        onSubmitAnswer={async () => undefined}
        profiles={profiles}
        showAnswerTab
        t={(key) => labels[key] ?? key}
        variant="game"
      />,
    );

    expect(view.container.querySelector(".chat-message-row--chat.is-other")).not.toBeNull();
    expect(view.container.querySelector(".chat-message-row--guess.is-own")).not.toBeNull();
    expect(view.container.querySelector(".chat-message-row--correct")).not.toBeNull();
    expect(screen.getByText("market")).toBeTruthy();
    expect(screen.getByText("Score +120")).toBeTruthy();
    expect(view.container.querySelector(".chat-system-row")?.textContent).toContain("The round started.");
  });

  it("keeps normal chat and answer submissions separate", async () => {
    const onSendChat = vi.fn(async () => undefined);
    const onSubmitAnswer = vi.fn(async () => undefined);

    render(
      <ChatPanel
        answerPlaceholder="Answer in Korean."
        currentUserId="me"
        formatMessage={(message) => message.content}
        language="ko"
        members={[]}
        messages={[]}
        onSendChat={onSendChat}
        onSubmitAnswer={onSubmitAnswer}
        profiles={{}}
        showAnswerTab
        t={(key) => labels[key] ?? key}
        variant="game"
      />,
    );

    fireEvent.change(screen.getByPlaceholderText("Type a message."), { target: { value: "hello" } });
    fireEvent.click(screen.getByRole("button", { name: "Send" }));
    await waitFor(() => expect(onSendChat).toHaveBeenCalledWith("hello"));

    fireEvent.click(screen.getByRole("tab", { name: "Answer" }));
    fireEvent.change(screen.getByPlaceholderText("Answer in Korean."), { target: { value: "market" } });
    fireEvent.click(screen.getByRole("button", { name: "Answer" }));
    await waitFor(() => expect(onSubmitAnswer).toHaveBeenCalledWith("market"));
  });

  it("shows explicit correct and wrong answer feedback in the answer composer", () => {
    const commonProps = {
      answerPlaceholder: "Answer in Korean.",
      currentUserId: "me",
      formatMessage: (message: ChatMessage) => message.content,
      language: "ko",
      members: [],
      messages: [],
      onSendChat: async () => undefined,
      onSubmitAnswer: async () => undefined,
      preferAnswerTab: true,
      profiles: {},
      showAnswerTab: true,
      t: (key: string) => labels[key] ?? key,
      variant: "game" as const,
    };
    const view = render(<ChatPanel {...commonProps} answerFeedback={{ id: 1, kind: "wrong", text: "Not correct." }} />);

    const firstWrongFeedback = screen.getByTestId("answer-feedback");
    expect(firstWrongFeedback.textContent).toContain("Not correct.");
    expect(firstWrongFeedback.className).toContain("answer-feedback--wrong");
    expect(firstWrongFeedback.dataset.feedbackKind).toBe("wrong");

    view.rerender(<ChatPanel {...commonProps} answerFeedback={{ id: 2, kind: "wrong", text: "Not correct." }} />);
    expect(screen.getByTestId("answer-feedback")).not.toBe(firstWrongFeedback);

    view.rerender(<ChatPanel {...commonProps} answerFeedback={{ id: 3, kind: "correct", text: "Correct! +180" }} />);
    expect(screen.getByTestId("answer-feedback").textContent).toContain("Correct! +180");
    expect(screen.getByTestId("answer-feedback").className).toContain("answer-feedback--correct");
    expect(screen.getByTestId("answer-feedback").dataset.feedbackKind).toBe("correct");
  });

  it("keeps a reader's scroll position and offers a new-message control", async () => {
    const view = render(
      <ChatPanel
        answerPlaceholder="Answer in Korean."
        currentUserId="me"
        formatMessage={(message) => message.content}
        language="ko"
        members={[]}
        messages={messages}
        onSendChat={async () => undefined}
        profiles={profiles}
        t={(key) => labels[key] ?? key}
        variant="waiting"
      />,
    );
    const list = view.container.querySelector("[role='log']") as HTMLDivElement;
    Object.defineProperties(list, {
      clientHeight: { configurable: true, value: 160 },
      scrollHeight: { configurable: true, value: 900 },
      scrollTop: { configurable: true, writable: true, value: 0 },
    });
    fireEvent.scroll(list);

    view.rerender(
      <ChatPanel
        answerPlaceholder="Answer in Korean."
        currentUserId="me"
        formatMessage={(message) => message.content}
        language="ko"
        members={[]}
        messages={[...messages, { id: 5, room_id: "room", round_id: null, user_id: "other", type: "chat", content: "new message", is_correct: false, created_at: "2026-07-29T10:19:00.000Z" }]}
        onSendChat={async () => undefined}
        profiles={profiles}
        t={(key) => labels[key] ?? key}
        variant="waiting"
      />,
    );

    await waitFor(() => expect(screen.getByRole("button", { name: "1 new messages" })).toBeTruthy());
  });
});
