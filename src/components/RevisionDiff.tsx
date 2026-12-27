"use client";

import { useState } from "react";
import { DartExplorer } from "./DartExplorer";
import { SampleExplorer } from "./SampleExplorer";

export function RevisionDiff() {
  const [mode, setMode] = useState<"sample" | "dart">("sample");
  return (
    <div className="mx-auto max-w-6xl px-4 py-8 sm:px-8">
      <header className="border-b-2 border-ink pb-5">
        <h1 className="text-3xl font-bold tracking-tight">정정 공시 비교</h1>
        <p className="mt-2 max-w-3xl text-muted">
          기준이 같은지 먼저 확인하고, 같을 때만 차액을 계산합니다.{" "}
          {mode === "sample"
            ? "회사명과 금액은 모두 가상의 샘플입니다."
            : "금액은 DART 공시 원문에서 자동으로 읽으므로, 중요한 판단에는 원문을 함께 확인해 주세요."}
        </p>
        <div role="group" aria-label="조회 방식" className="mt-4 flex flex-wrap gap-2">
          {([["sample", "가상 샘플 4종"], ["dart", "실제 DART 공시 조회"]] as const).map(([id, label]) => (
            <button
              key={id}
              type="button"
              aria-pressed={mode === id}
              onClick={() => setMode(id)}
              className="cursor-pointer rounded border border-ink px-4 py-2 font-semibold aria-pressed:bg-ink aria-pressed:text-white"
            >
              {label}
            </button>
          ))}
        </div>
      </header>
      {mode === "sample" ? <SampleExplorer /> : <DartExplorer onUseSamples={() => setMode("sample")} />}
    </div>
  );
}
