"use client";

import { useState } from "react";
import { toAgentOutput } from "@/lib/agentOutput";
import { diffFilings } from "@/lib/diffEngine";
import { comparisonReason, resolvePair } from "@/lib/query";
import { SAMPLES } from "@/lib/samples";
import { DiffTable } from "./DiffTable";
import { Excerpts } from "./Excerpts";
import { FilingHeader } from "./FilingHeader";
import { HoldNotice } from "./HoldNotice";
import { QueryPanel } from "./QueryPanel";

export function RevisionDiff() {
  const [pair, setPair] = useState(SAMPLES[0]!);
  const [view, setView] = useState<"read" | "json">("read");
  const [question, setQuestion] = useState("");
  const diff = diffFilings(pair.original, pair.revised);

  const ask = (q: string) => {
    setPair(resolvePair(q, pair) ?? pair);
    setQuestion(q);
  };

  return (
    <div className="mx-auto max-w-6xl px-4 py-8 sm:px-8">
      <header className="border-b-2 border-ink pb-5">
        <h1 className="text-3xl font-bold tracking-tight">정정 공시 비교</h1>
        <p className="mt-2 max-w-2xl text-muted">
          기준이 같은지 먼저 확인하고, 같을 때만 차액을 계산합니다. 회사명과 금액은 모두 가상의 샘플입니다.
        </p>
      </header>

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
          <div className="flex flex-wrap items-center justify-between gap-3">
            <h2 className="text-xl font-bold">{pair.caseLabel} {pair.company}</h2>
            <div role="group" aria-label="출력 형식" className="flex rounded border border-ink text-sm">
              {([["read", "읽기 화면"], ["json", "에이전트용 JSON"]] as const).map(([id, label]) => (
                <button
                  key={id}
                  type="button"
                  aria-pressed={view === id}
                  onClick={() => setView(id)}
                  className="cursor-pointer px-3 py-1.5 aria-pressed:bg-ink aria-pressed:text-white"
                >
                  {label}
                </button>
              ))}
            </div>
          </div>

          <QueryPanel key={pair.id} pair={pair} question={question} onAsk={ask} showAnswer={view === "read"} />

          {view === "json" ? (
            <pre
              data-testid="agent-json"
              tabIndex={0}
              className="mt-6 max-h-[40rem] overflow-auto rounded bg-ink p-4 font-mono text-xs leading-relaxed text-white"
            >
              {JSON.stringify(toAgentOutput(pair, question || undefined), null, 2)}
            </pre>
          ) : (
            <div className="mt-6 space-y-6">
              {diff.status === "held" && <HoldNotice reasons={diff.holdReasons} />}
              <FilingHeader pair={pair} />
              {diff.status === "compared" && diff.unitNormalized && (
                <p data-testid="unit-note" className="text-sm">
                  {comparisonReason(diff, pair)}
                </p>
              )}
              <DiffTable diff={diff} />
              <Excerpts pair={pair} diff={diff} />
            </div>
          )}
        </main>
      </div>
    </div>
  );
}
