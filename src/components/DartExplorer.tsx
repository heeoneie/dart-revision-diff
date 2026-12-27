"use client";

import { useRef, useState } from "react";
import type { SearchResult } from "@/lib/dart/service";
import type { RevisionPairRef } from "@/lib/dart/pairs";
import type { RevisionPair, Scope } from "@/lib/types";
import { ComparisonView } from "./ComparisonView";

// 최근 2년 안에 정기보고서를 정정한 상장사
const SUGGESTIONS = ["노드메이슨", "고려아연", "GS건설", "한화"];

async function getJson<T>(url: string, signal: AbortSignal): Promise<T> {
  const res = await fetch(url, { signal });
  const body = await res.json().catch(() => null);
  if (!res.ok || !body) throw new Error(body?.message ?? "서버가 응답하지 않습니다. 잠시 뒤 다시 시도해 주세요.");
  return body as T;
}

export function DartExplorer({ onUseSamples }: { onUseSamples: () => void }) {
  const [draft, setDraft] = useState("");
  const [result, setResult] = useState<SearchResult | null>(null);
  const [selected, setSelected] = useState<RevisionPairRef | null>(null);
  const [scope, setScope] = useState<Scope | null>(null);
  const [pair, setPair] = useState<RevisionPair | null>(null);
  const [question, setQuestion] = useState("");
  const [loading, setLoading] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const inFlight = useRef<AbortController | null>(null);

  /** 새 요청을 시작하면 앞선 요청의 늦은 응답은 버린다. */
  async function run<T>(message: string, url: string, apply: (body: T) => void) {
    inFlight.current?.abort();
    const controller = new AbortController();
    inFlight.current = controller;
    setError(null);
    setLoading(message);
    try {
      const body = await getJson<T>(url, controller.signal);
      if (!controller.signal.aborted) apply(body);
    } catch (e) {
      if (!controller.signal.aborted)
        setError(e instanceof Error && !(e instanceof TypeError) ? e.message : "서버에 연결하지 못했습니다.");
    } finally {
      if (inFlight.current === controller) setLoading(null);
    }
  }

  const find = (params: Record<string, string>) => {
    setResult(null);
    setSelected(null);
    setPair(null);
    void run<SearchResult>("회사와 정정 공시를 찾는 중입니다.", `/api/dart/search?${new URLSearchParams(params)}`, setResult);
  };

  const compare = (corpCode: string, ref: RevisionPairRef, nextScope: Scope | null) => {
    setSelected(ref);
    setScope(nextScope);
    setPair(null);
    setQuestion("");
    const params = new URLSearchParams({
      corpCode, original: ref.original.receiptNo, revised: ref.revised.receiptNo, ...(nextScope && { scope: nextScope }),
    });
    void run<{ engineInput: RevisionPair }>("두 공시의 원문을 읽는 중입니다.", `/api/dart/compare?${params}`, (b) => setPair(b.engineInput));
  };

  const company = result?.company;
  return (
    <main className="mt-6 space-y-6">
      <section aria-label="회사 검색">
        <form
          onSubmit={(e) => {
            e.preventDefault();
            if (draft.trim()) find({ q: draft.trim() });
          }}
          className="flex max-w-xl flex-wrap gap-2"
        >
          <label htmlFor="company" className="w-full text-sm">회사명 또는 종목코드</label>
          <input
            id="company"
            value={draft}
            maxLength={50}
            onChange={(e) => setDraft(e.target.value)}
            className="min-w-0 flex-1 rounded border border-muted bg-white px-3 py-2"
          />
          <button type="submit" className="shrink-0 cursor-pointer rounded bg-ink px-4 py-2 font-semibold text-white">검색</button>
        </form>
        <div className="mt-2 flex flex-wrap gap-x-4 gap-y-1 text-sm">
          {SUGGESTIONS.map((name) => (
            <button
              key={name}
              type="button"
              onClick={() => {
                setDraft(name);
                find({ q: name });
              }}
              className="cursor-pointer py-1 text-muted underline underline-offset-4 hover:text-ink"
            >
              {name}
            </button>
          ))}
        </div>
      </section>

      <p role="status" className={loading ? "" : "sr-only"}>{loading}</p>
      {error && (
        <div role="alert" className="rounded border-2 border-hold bg-hold-bg p-4 text-hold">
          <p>{error}</p>
          {selected && (
            <p className="mt-2 flex gap-4 text-sm">
              {([["원공시 원문", selected.original], ["정정본 원문", selected.revised]] as const).map(([label, f]) => (
                <a key={label} href={`https://dart.fss.or.kr/dsaf001/main.do?rcpNo=${f.receiptNo}`} target="_blank" rel="noreferrer" className="underline underline-offset-4">
                  {label}
                </a>
              ))}
            </p>
          )}
          <button type="button" onClick={onUseSamples} className="mt-3 cursor-pointer rounded border border-hold px-3 py-1.5 font-semibold">
            가상 샘플로 보기
          </button>
        </div>
      )}

      {result && !company && (
        <section aria-label="회사 선택">
          <h2 className="font-bold">어느 회사인가요?</h2>
          <ul className="mt-2 flex flex-wrap gap-2">
            {result.companies.map((c) => (
              <li key={c.corpCode}>
                <button type="button" onClick={() => find({ corpCode: c.corpCode })} className="cursor-pointer rounded border border-rule bg-white px-3 py-1.5 hover:border-ink">
                  {c.name} <span className="text-sm text-muted">{c.stockCode}</span>
                </button>
              </li>
            ))}
          </ul>
        </section>
      )}

      {company && (
        <section aria-label="정정 공시 목록">
          <h2 className="font-bold">{company.name}의 최근 2년 정기보고서 정정</h2>
          {result.pairs.length === 0 ? (
            <p className="mt-2">기재정정된 사업·반기·분기보고서가 없습니다.</p>
          ) : (
            <ul className="mt-2 max-h-72 overflow-y-auto border-y border-rule">
              {result.pairs.map((p) => (
                <li key={p.id} className="border-b border-rule last:border-b-0">
                  <button
                    type="button"
                    aria-pressed={p.id === selected?.id}
                    onClick={() => compare(company.corpCode, p, null)}
                    className="w-full cursor-pointer px-3 py-2.5 text-left hover:bg-white aria-pressed:bg-ink aria-pressed:text-white"
                  >
                    <span className="block font-semibold">{p.reportName}</span>
                    <span className="block text-sm opacity-80">
                      {p.original.isRevision ? "앞선 정정본" : "원공시"} {p.original.filedAt} → 정정본 {p.revised.filedAt}
                    </span>
                  </button>
                </li>
              ))}
            </ul>
          )}
        </section>
      )}

      {pair && company && selected && (
        <section aria-label="비교 결과" className="border-t-2 border-ink pt-6">
          <ComparisonView pair={pair} question={question} onAsk={setQuestion}>
            <div role="group" aria-label="재무제표 기준" className="mt-3 flex flex-wrap items-center gap-4 text-sm">
              <span className="text-muted">{pair.topic}</span>
              {([["consolidated", "연결로 보기"], ["separate", "별도로 보기"]] as const).map(([id, label]) => (
                <button
                  key={id}
                  type="button"
                  aria-pressed={(scope ?? pair.revised.basis.scope) === id}
                  onClick={() => compare(company.corpCode, selected, id)}
                  className="cursor-pointer underline-offset-4 aria-pressed:font-bold aria-pressed:underline"
                >
                  {label}
                </button>
              ))}
            </div>
          </ComparisonView>
        </section>
      )}
    </main>
  );
}
