import { describe, expect, it } from "vitest";
import { toAgentOutput } from "@/lib/agentOutput";
import { resolvePair } from "@/lib/query";
import { findSample, SAMPLES } from "@/lib/samples";

const payload = (id: string, q?: string) => toAgentOutput(findSample(id)!, q);

describe("PRD 필수 케이스의 판단 근거 Payload", () => {
  it("케이스 A: 124억 → 98억은 -26억, -20.97%", () => {
    const p = payload("normal");
    expect(p).toMatchObject({ caseLabel: "케이스 A", comparable: true, normalizedUnit: "원" });
    expect(p.delta?.operatingIncome).toMatchObject({ amount: "-2600000000", changePct: -20.97 });
  });

  it("케이스 B: 단위를 맞췄다는 근거를 사유에 적는다", () => {
    const p = payload("unit");
    expect(p.comparable).toBe(true);
    expect(p.reason).toContain("백만원에서 억원");
    expect(p.delta?.operatingIncome).toMatchObject({ amount: "-2476000000", tolerance: "100000000" });
  });

  it("케이스 C: 별도와 연결", () => {
    expect(payload("scope")).toMatchObject({
      comparable: false, delta: null, normalizedUnit: null,
      reason: "원공시는 별도 기준, 정정본은 연결 기준이므로 차액 계산을 보류했습니다.",
    });
  });

  it("케이스 D: 분기와 누적은 개월 수까지 밝힌다", () => {
    expect(payload("period")).toMatchObject({
      comparable: false, delta: null, normalizedUnit: null,
      reason: "원공시는 분기(3개월) 기준, 정정본은 누적(9개월) 기준이므로 차액 계산을 보류했습니다.",
    });
  });
});

describe("원문 근거", () => {
  it.each(SAMPLES.map((s) => [s.caseLabel, s] as const))("%s: 비교 항목은 매출액, 영업이익, 당기순이익이고 발췌에 금액이 그대로 있다", (_, s) => {
    for (const f of [s.original, s.revised]) {
      expect(f.items.map((i) => i.label)).toEqual(["매출액", "영업이익", "당기순이익"]);
      for (const i of f.items) expect(i.excerpt).toContain(i.value);
      expect(f.filedAt).toMatch(/^\d{4}-\d{2}-\d{2} \d{2}:\d{2}$/);
      expect(f.excerptHeader.unit).toContain(f.unit!);
      expect(f.excerptHeader.statement).toContain("손익계산서");
    }
  });

  it("citations는 보류 상태에서도 양쪽의 기준과 금액 근거를 담는다", () => {
    const { citations } = payload("scope");
    for (const side of ["original", "revised"])
      expect(citations.filter((c) => c.side === side).map((c) => c.supports)).toEqual([
        "basis", "revenue", "operatingIncome", "netIncome",
      ]);
    expect(citations[0]).toMatchObject({ receiptNo: "SAMPLE-0005", text: expect.stringContaining("별도 손익계산서") });
  });
});

describe("resolvePair", () => {
  const current = findSample("normal")!;
  it.each([
    ["A기업 정정 공시에서 영업이익이 얼마나 바뀌었나?", "normal"],
    ["C기업 정정 공시에서 영업이익이 얼마나 바뀌었나?", "scope"],
    ["케이스 D 매출은?", "period"],
    ["한빛식품 매출은?", "unit"],
    ["영업이익 얼마나 바뀌었어?", "normal"],
  ])("%s", (q, id) => expect(resolvePair(q, current)?.id).toBe(id));

  it("두 회사를 함께 물으면 고르지 않는다", () => {
    expect(resolvePair("가온전자랑 한빛식품 영업이익은?", current)).toBeNull();
  });
});
