"use client";

import { useState } from "react";
import { resolvePair } from "@/lib/query";
import { SAMPLES } from "@/lib/samples";
import { ComparisonView } from "./ComparisonView";

export function SampleExplorer() {
  const [pair, setPair] = useState(SAMPLES[0]!);
  const [question, setQuestion] = useState("");

  const ask = (q: string) => {
    setPair(resolvePair(q, pair) ?? pair);
    setQuestion(q);
  };

  return (
    <div className="mt-6 grid gap-8 lg:grid-cols-[15rem_minmax(0,1fr)]">
      <nav aria-label="샘플 공시">
        <ul className="grid gap-1 sm:grid-cols-2 lg:grid-cols-1">
          {SAMPLES.map((s) => (
            <li key={s.id}>
              <button
                type="button"
                aria-pressed={s.id === pair.id}
                onClick={() => {
                  setPair(s);
                  setQuestion("");
                }}
                className="w-full cursor-pointer rounded px-3 py-2.5 text-left hover:bg-white aria-pressed:bg-ink aria-pressed:text-white"
              >
                <span className="block font-semibold">{s.caseLabel} {s.company}</span>
                <span className="block text-sm opacity-80">{s.topic}</span>
              </button>
            </li>
          ))}
        </ul>
      </nav>
      <main className="min-w-0">
        <ComparisonView pair={pair} question={question} onAsk={ask} />
      </main>
    </div>
  );
}
