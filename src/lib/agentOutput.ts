import { diffFilings } from "./diffEngine";
import { answerQuestion, comparisonReason } from "./query";
import type { Filing, HeldValue, ItemDiff, RevisionPair } from "./types";

const source = (f: Filing) => ({
  receiptNo: f.receiptNo, title: f.title, url: f.url ?? null, filedAt: f.filedAt, unit: f.unit, basis: f.basis,
});
// 큰 금액이 JSON 숫자에서 깨지지 않도록 원 단위 금액은 문자열로 내보낸다.
const value = (v: HeldValue | null) => v && { raw: v.raw, unit: v.unit, won: v.won?.toString() ?? null };

const deltaOf = (i: ItemDiff) =>
  i.kind === "added" || i.kind === "removed"
    ? { kind: i.kind, amount: null, changePct: null, signFlip: null, tolerance: null }
    : {
        kind: i.kind, amount: i.diffWon.toString(), changePct: i.changePct,
        signFlip: i.signFlip, tolerance: i.toleranceWon.toString(),
      };

/** supports: 이 원문이 뒷받침하는 판단. "basis" 또는 항목 id */
function citationsOf(side: "original" | "revised", f: Filing) {
  const { section, statement, period, unit } = f.excerptHeader;
  const at = { side, receiptNo: f.receiptNo, url: f.url ?? null, section };
  return [
    { ...at, supports: "basis", text: `${statement} / ${period} / ${unit}` },
    ...f.items.map((i) => ({ ...at, supports: i.id, text: i.excerpt })),
  ];
}

/** 에이전트용 판단 근거. 비교 가능 여부와 사유가 금액보다 앞에 온다. */
export function toAgentOutput(pair: RevisionPair, question?: string) {
  const diff = diffFilings(pair.original, pair.revised);
  return {
    schemaVersion: "1.0",
    isSampleData: pair.source === "sample",
    sampleId: pair.source === "sample" ? pair.id : null,
    caseLabel: pair.caseLabel,
    company: pair.company,
    comparable: diff.status === "compared",
    reason: comparisonReason(diff, pair),
    holdReasons: diff.status === "held" ? diff.holdReasons : [],
    normalizedUnit: diff.status === "compared" ? "원" : null,
    delta:
      diff.status === "compared" ? Object.fromEntries(diff.items.map((i) => [i.id, deltaOf(i)])) : null,
    items: diff.items.map((i) => ({
      id: i.id, label: i.label, original: value(i.original), revised: value(i.revised),
    })),
    ...(question && { query: { question, ...answerQuestion(question, pair) } }),
    statedReason: pair.statedReason,
    warnings: pair.warnings ?? [],
    citations: [...citationsOf("original", pair.original), ...citationsOf("revised", pair.revised)],
    sources: { original: source(pair.original), revised: source(pair.revised) },
  };
}
