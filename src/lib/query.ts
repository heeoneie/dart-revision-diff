import { diffFilings } from "./diffEngine";
import { describeBasis, formatPct, formatSide, formatWon } from "./format";
import { SAMPLES } from "./samples";
import type { DiffResult, ItemDiff, RevisionPair } from "./types";

export type Intent = "item" | "summary" | "largest" | "reason" | "basis" | "unsupported";

export interface QueryAnswer {
  intent: Intent;
  itemIds: string[];
  /** held: 보류라서 차액을 답하지 않음 */
  status: "answered" | "held" | "unsupported";
  answer: string;
}

// 긴 표현을 먼저 두어 "영업이익"이 다른 "이익"으로 읽히지 않게 한다.
const ITEM_WORDS: [string, string[]][] = [
  ["operatingIncome", ["영업이익", "영업손실", "영업손익"]],
  ["netIncome", ["당기순이익", "당기순손실", "순이익", "순손실"]],
  ["revenue", ["매출액", "매출", "수익"]],
];

const NOT_COVERED = /자산|부채|자본|매출채권|매출원가|매출총이익|수익률|영업이익률|주가|매수|매도|전망|예측|목표가/;

/** 질문에 적힌 회사. "가온전자", "A기업", "케이스 A"를 알아본다. */
function mentionedPairs(q: string): RevisionPair[] {
  const letters = [...q.matchAll(/케이스([A-D])|([A-D])(?:기업|회사|사)/gi)].map((m) => (m[1] ?? m[2])!.toUpperCase());
  return SAMPLES.filter((s) => q.includes(s.company) || letters.includes(s.caseLabel?.slice(-1) ?? ""));
}

/** 질문이 가리키는 공시. 회사가 없으면 current, 둘 이상이면 고르지 않고 null. */
export function resolvePair(question: string, current: RevisionPair | null): RevisionPair | null {
  const found = mentionedPairs(question.replace(/\s+/g, ""));
  return found.length > 1 ? null : (found[0] ?? current);
}

export function parseQuestion(question: string): { intent: Intent; itemIds: string[] } {
  const q = question.replace(/\s+/g, "");
  if (mentionedPairs(q).length > 1 || NOT_COVERED.test(q)) return { intent: "unsupported", itemIds: [] };
  const itemIds = ITEM_WORDS.filter(([, words]) => words.some((w) => q.includes(w))).map(([id]) => id);

  if (/왜|이유|사유|원인/.test(q)) return { intent: "reason", itemIds };
  if (/기준|단위|비교(가능|할수|해도)/.test(q) || (itemIds.length === 0 && /연결|별도|누적|분기/.test(q)))
    return { intent: "basis", itemIds };
  if (/가장|제일|최대/.test(q)) return { intent: "largest", itemIds: [] };
  if (itemIds.length > 0) return { intent: "item", itemIds };
  if (/요약|정리|뭐가|무엇|바뀌|바뀐|변경|달라|정정|차이|전체/.test(q)) return { intent: "summary", itemIds };
  return { intent: "unsupported", itemIds: [] };
}

export function describeItem(item: ItemDiff): string {
  if (item.kind === "added") return `${item.label}: 정정본에 새로 기재됨 (${formatSide(item.revised)})`;
  if (item.kind === "removed") return `${item.label}: 정정본에서 빠짐 (원공시 ${formatSide(item.original)})`;
  const values = `${formatSide(item.original)} → ${formatSide(item.revised)}`;
  if (item.kind === "unchanged") return `${item.label}: 변동 없음 (${values})`;
  if (item.kind === "within_rounding")
    return `${item.label}: 표시 단위 차이 안이라 바뀌었다고 볼 수 없음 (${values})`;
  const rate = item.signFlip ?? (item.changePct === null ? "증감률 계산 불가" : formatPct(item.changePct));
  const tolerance = item.toleranceWon > 0n ? `, 표시 단위 오차 최대 ${formatWon(item.toleranceWon)}` : "";
  return `${item.label}: ${values}, ${formatWon(item.diffWon, { sign: true })} (${rate}${tolerance})`;
}

/** 비교할 수 있는지, 또는 왜 보류했는지 설명한다. */
export function comparisonReason(diff: DiffResult, pair: RevisionPair): string {
  if (diff.status === "held") return diff.holdReasons.map((r) => r.message).join("\n");
  const same = "두 공시의 회계 기간, 재무제표 기준, 통화가 같아 비교할 수 있습니다.";
  return diff.unitNormalized
    ? `${same} 표시 단위가 ${pair.original.unit}에서 ${pair.revised.unit}으로 바뀌어 원 단위로 맞춘 뒤 비교했습니다.`
    : `${same} 표시 단위는 둘 다 ${pair.original.unit}입니다.`;
}

export function answerQuestion(question: string, pair: RevisionPair): QueryAnswer {
  const { intent, itemIds } = parseQuestion(question);
  const diff = diffFilings(pair.original, pair.revised);

  if (intent === "unsupported")
    return {
      intent, itemIds, status: "unsupported",
      answer:
        "이 질문에는 답할 수 없습니다. 한 번에 한 회사씩, 매출액, 영업이익, 당기순이익의 정정 내용이나 비교 기준, 정정사유를 물어봐 주세요.",
    };

  // 보류 상태에서는 어떤 질문이든 보류 사유가 먼저 나온다.
  if (diff.status === "held") {
    const lines = [comparisonReason(diff, pair), ...diff.holdReasons.flatMap((r) => [r.explanation, r.resolution])];
    if (intent === "reason") lines.push(`공시에 적힌 정정사유: ${pair.statedReason}`);
    for (const i of diff.items.filter((x) => itemIds.includes(x.id)))
      lines.push(`${i.label} 기재 금액: 원공시 ${formatSide(i.original)}, 정정본 ${formatSide(i.revised)} (차액 계산 안 함)`);
    return { intent, itemIds, status: "held", answer: lines.join("\n") };
  }

  const done = (answer: string, ids = itemIds): QueryAnswer => ({ intent, itemIds: ids, status: "answered", answer });

  if (intent === "reason") return done(`공시에 적힌 정정사유: ${pair.statedReason}`);
  if (intent === "basis")
    return done(`${comparisonReason(diff, pair)}\n비교 기준: ${describeBasis(pair.original.basis)}`);

  if (intent === "item") {
    const found = diff.items.filter((i) => itemIds.includes(i.id));
    return done(found.length ? found.map(describeItem).join("\n") : "두 공시에서 해당 항목을 확인하지 못했습니다.");
  }

  const changed = diff.items.filter((i) => i.kind !== "unchanged" && i.kind !== "within_rounding");
  if (changed.length === 0) return done("금액이 바뀐 항목이 없습니다.");
  if (intent === "largest") {
    const size = (i: ItemDiff) => ("diffWon" in i ? (i.diffWon < 0n ? -i.diffWon : i.diffWon) : -1n);
    const max = changed.reduce((m, i) => (size(i) > size(m) ? i : m));
    const top = changed.filter((i) => size(i) === size(max));
    return done(`차액이 가장 큰 항목입니다.\n${top.map(describeItem).join("\n")}`, top.map((i) => i.id));
  }
  return done(
    `${diff.items.length}개 항목 중 ${changed.length}개가 바뀌었습니다.\n${changed.map(describeItem).join("\n")}`,
    changed.map((i) => i.id),
  );
}
