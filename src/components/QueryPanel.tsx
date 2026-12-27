"use client";

import { useState } from "react";
import { answerQuestion } from "@/lib/query";
import type { RevisionPair } from "@/lib/types";

const EXAMPLES = [
  "영업이익 얼마나 바뀌었어?", "가장 크게 바뀐 항목은?", "두 공시 기준이 같아?", "왜 정정했어?",
];

export function QueryPanel({ pair, question, onAsk, showAnswer }: {
  pair: RevisionPair;
  question: string;
  onAsk: (q: string) => void;
  showAnswer: boolean;
}) {
  const [draft, setDraft] = useState(question);
  const result = question ? answerQuestion(question, pair) : null;

  return (
    <section aria-label="질문하기" className="mt-5">
      <form
        onSubmit={(e) => {
          e.preventDefault();
          onAsk(draft.trim());
        }}
        className="flex gap-2"
      >
        <label htmlFor="question" className="sr-only">공시에 대해 질문하기</label>
        <input
          id="question"
          value={draft}
          maxLength={300}
          onChange={(e) => setDraft(e.target.value)}
          placeholder={pair.source === "sample" ? "예: A기업 정정 공시에서 영업이익이 얼마나 바뀌었나?" : "예: 영업이익이 얼마나 바뀌었나?"}
          className="min-w-0 flex-1 rounded border border-muted bg-white px-3 py-2"
        />
        <button type="submit" className="shrink-0 cursor-pointer rounded bg-ink px-4 py-2 font-semibold text-white">
          질문
        </button>
      </form>
      <div className="mt-2 flex flex-wrap gap-x-4 gap-y-1 text-sm">
        {EXAMPLES.map((q) => (
          <button
            key={q}
            type="button"
            onClick={() => {
              setDraft(q);
              onAsk(q);
            }}
            className="cursor-pointer py-1 text-muted underline underline-offset-4 hover:text-ink"
          >
            {q}
          </button>
        ))}
      </div>
      <div aria-live="polite">
        {showAnswer && result && (
          <p
            data-testid="answer"
            data-status={result.status}
            className="mt-3 whitespace-pre-line rounded bg-white p-4 leading-relaxed data-[status=held]:bg-hold-bg data-[status=held]:text-hold"
          >
            {result.answer}
          </p>
        )}
      </div>
    </section>
  );
}
