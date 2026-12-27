"use client";

import { useState } from "react";
import { toAgentOutput } from "@/lib/agentOutput";
import { diffFilings } from "@/lib/diffEngine";
import { comparisonReason } from "@/lib/query";
import type { RevisionPair } from "@/lib/types";
import { DiffTable } from "./DiffTable";
import { Excerpts } from "./Excerpts";
import { FilingHeader } from "./FilingHeader";
import { HoldNotice } from "./HoldNotice";
import { QueryPanel } from "./QueryPanel";

/** 샘플과 실제 공시가 함께 쓰는 비교 화면 */
export function ComparisonView({ pair, question, onAsk, children }: {
  pair: RevisionPair;
  question: string;
  onAsk: (q: string) => void;
  children?: React.ReactNode;
}) {
  const [view, setView] = useState<"read" | "json">("read");
  const diff = diffFilings(pair.original, pair.revised);
  const unchanged = diff.status === "compared" && diff.items.every((i) => i.kind === "unchanged");

  return (
    <>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h2 className="text-xl font-bold">{[pair.caseLabel, pair.company].filter(Boolean).join(" ")}</h2>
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
      {children}

      <QueryPanel key={pair.id} pair={pair} question={question} onAsk={onAsk} showAnswer={view === "read"} />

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
          {pair.warnings && pair.warnings.length > 0 && (
            <ul className="space-y-1 text-sm text-hold">
              {pair.warnings.map((w) => <li key={w}>{w}</li>)}
            </ul>
          )}
          {diff.status === "compared" && diff.unitNormalized && (
            <p data-testid="unit-note" className="text-sm">{comparisonReason(diff, pair)}</p>
          )}
          {unchanged && (
            <p className="text-sm">이 정정에서는 아래 항목의 금액이 바뀌지 않았습니다. 바뀐 내용은 원문의 정정신고에서 확인할 수 있습니다.</p>
          )}
          <DiffTable diff={diff} urls={{ original: pair.original.url, revised: pair.revised.url }} />
          <Excerpts pair={pair} diff={diff} />
        </div>
      )}
    </>
  );
}
