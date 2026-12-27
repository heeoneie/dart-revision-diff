import { describe, expect, it } from "vitest";
import { checkBasis, diffFilings, toWon } from "@/lib/diffEngine";
import { findSample, SAMPLES } from "@/lib/samples";
import type { Basis, Filing, Unit } from "@/lib/types";

const basis: Basis = {
  scope: "consolidated", periodType: "annual",
  periodStart: "2025-01-01", periodEnd: "2025-12-31", currency: "KRW",
};
const filing = (value: string | null, unit: Unit = "백만원", b: Partial<Basis> = {}): Filing => ({
  receiptNo: "T", title: "T", filedAt: "2026-01-01 09:00", unit, excerptHeader: { section: "", statement: "", period: "", unit: "" }, basis: { ...basis, ...b },
  items: value === null ? [] : [{ id: "x", label: "항목", value, excerpt: value }],
});
const compare = (a: Filing, b: Filing) => {
  const r = diffFilings(a, b);
  if (r.status !== "compared") throw new Error("비교되어야 합니다");
  return r;
};
const sample = (id: string) => {
  const p = findSample(id)!;
  return diffFilings(p.original, p.revised);
};

describe("toWon", () => {
  it.each([
    ["1,234", "백만원", 1_234_000_000n],
    ["12.34", "억원", 1_234_000_000n],
    ["(1,234)", "천원", -1_234_000n],
    ["△5", "억원", -500_000_000n],
    ["▲5", "원", -5n],
    ["-7", "원", -7n],
    ["0", "억원", 0n],
  ] as const)("%s%s", (raw, unit, won) => expect(toWon(raw, unit)).toBe(won));

  it("안전한 정수 범위를 넘는 금액도 정확하다", () => {
    expect(toWon("123,456,789,012", "백만원")).toBe(123_456_789_012_000_000n);
  });

  it.each(["", "-", "abc", "(12", "1.2.3", "해당없음"])("읽을 수 없는 값 %j은 0으로 넘기지 않고 오류를 낸다", (raw) => {
    expect(() => toWon(raw, "원")).toThrow();
  });
});

describe("checkBasis", () => {
  it("기준이 같으면 사유가 없다", () => expect(checkBasis(basis, basis)).toEqual([]));

  it.each([
    ["SCOPE_MISMATCH", { scope: "separate" }],
    ["PERIOD_TYPE_MISMATCH", { periodType: "quarter", periodStart: "2025-10-01" }],
    ["PERIOD_RANGE_MISMATCH", { periodStart: "2024-01-01", periodEnd: "2024-12-31" }],
    ["CURRENCY_MISMATCH", { currency: "USD" }],
    ["BASIS_UNKNOWN", { scope: null }],
    ["BASIS_UNKNOWN", { periodType: null }],
    ["BASIS_UNKNOWN", { periodEnd: null }],
    ["BASIS_UNKNOWN", { currency: null }],
  ] as [string, Partial<Basis>][])("%s %j", (code, change) => {
    expect(checkBasis(basis, { ...basis, ...change }).map((r) => r.code)).toEqual([code]);
  });

  it("양쪽 모두 확인되지 않아도 같다고 보지 않는다", () => {
    const unknown = { ...basis, scope: null };
    expect(checkBasis(unknown, unknown).map((r) => r.code)).toEqual(["BASIS_UNKNOWN"]);
  });

  it("여러 기준이 다르면 모두 알린다", () => {
    const codes = checkBasis(basis, { ...basis, scope: "separate", currency: "USD" }).map((r) => r.code);
    expect(codes).toEqual(["SCOPE_MISMATCH", "CURRENCY_MISMATCH"]);
  });
});

describe("diffFilings", () => {
  it("같은 단위의 차액과 증감률을 계산한다", () => {
    expect(compare(filing("200"), filing("150")).items[0]).toMatchObject({
      kind: "changed", diffWon: -50_000_000n, changePct: -25, toleranceWon: 0n,
    });
  });

  it("같은 단위에서는 한 눈금 차이도 변경이다", () => {
    expect(compare(filing("200"), filing("201")).items[0]).toMatchObject({ kind: "changed", diffWon: 1_000_000n });
  });

  it("최초 금액이 0이면 증감률은 null", () => {
    expect(compare(filing("0"), filing("10")).items[0]).toMatchObject({ kind: "changed", changePct: null, signFlip: null });
  });

  it("부호가 바뀌면 증감률 대신 전환을 표시한다", () => {
    expect(compare(filing("100"), filing("(20)")).items[0]).toMatchObject({ changePct: null, signFlip: "적자전환" });
    expect(compare(filing("(20)"), filing("100")).items[0]).toMatchObject({ changePct: null, signFlip: "흑자전환" });
  });

  it("손실이 줄면 증감률은 양수", () => {
    expect(compare(filing("(100)"), filing("(80)")).items[0]).toMatchObject({ diffWon: 20_000_000n, changePct: 20 });
  });

  it("단위가 다르면 거친 단위 한 눈금 미만은 변경으로 보지 않는다", () => {
    expect(compare(filing("199"), filing("1", "억원")).items[0]).toMatchObject({ kind: "within_rounding" });
    expect(compare(filing("200"), filing("1", "억원")).items[0]).toMatchObject({ kind: "changed" });
  });

  it("추가되거나 빠진 항목을 0으로 채우지 않는다", () => {
    expect(compare(filing(null), filing("5")).items[0]).toMatchObject({ kind: "added", original: null });
    expect(compare(filing("5"), filing(null)).items[0]).toMatchObject({ kind: "removed", revised: null });
  });

  it("보류 결과에는 차액 필드가 없다", () => {
    const r = diffFilings(filing("200"), filing("150", "백만원", { scope: "separate" }));
    expect(r.status).toBe("held");
    expect(Object.keys(r.items[0]!).sort()).toEqual(["id", "label", "original", "revised"]);
  });
});

describe("내장 샘플", () => {
  it("4건이 서로 다른 경우를 보여준다", () => {
    expect(SAMPLES.map((s) => sample(s.id).status)).toEqual(["compared", "compared", "held", "held"]);
  });

  it("정상 비교", () => {
    const r = sample("normal");
    expect(r.items.find((i) => i.id === "revenue")).toMatchObject({ kind: "unchanged" });
    expect(r.items.find((i) => i.id === "operatingIncome")).toMatchObject({ diffWon: -2_600_000_000n, changePct: -20.97 });
  });

  it("단위 정규화", () => {
    const r = sample("unit");
    expect(r).toMatchObject({ status: "compared", unitNormalized: true });
    expect(r.items.find((i) => i.id === "revenue")).toMatchObject({ kind: "within_rounding" });
    expect(r.items.find((i) => i.id === "operatingIncome")).toMatchObject({ kind: "changed", diffWon: -2_476_000_000n });
  });

  it("별도와 연결, 분기와 누적은 각각 한 가지 사유로 보류한다", () => {
    expect(sample("scope")).toMatchObject({ holdReasons: [{ code: "SCOPE_MISMATCH", original: "별도", revised: "연결" }] });
    expect(sample("period")).toMatchObject({ holdReasons: [{ code: "PERIOD_TYPE_MISMATCH" }] });
    expect((sample("period") as { holdReasons: unknown[] }).holdReasons).toHaveLength(1);
  });
});
