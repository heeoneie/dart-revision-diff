import { describe, expect, it } from "vitest";
import { GET } from "@/app/api/compare/route";
import { POST } from "@/app/api/query/route";
import { toAgentOutput } from "@/lib/agentOutput";
import { formatWon } from "@/lib/format";
import { answerQuestion, parseQuestion } from "@/lib/query";
import { findSample } from "@/lib/samples";

const ask = (id: string, q: string) => answerQuestion(q, findSample(id)!);

describe("parseQuestion", () => {
  it.each([
    ["영업이익 얼마나 바뀌었어?", "item", ["operatingIncome"]],
    ["연결 영업 이익 차이는?", "item", ["operatingIncome"]],
    ["매출이랑 순이익 알려줘", "item", ["netIncome", "revenue"]],
    ["가장 크게 바뀐 항목은?", "largest", []],
    ["왜 정정했어?", "reason", []],
    ["두 공시 기준이 같아?", "basis", []],
    ["뭐가 바뀌었어?", "summary", []],
    ["자산총계는?", "unsupported", []],
    ["가온전자랑 한빛식품 매출은?", "unsupported", []],
    ["매출채권은 얼마야?", "unsupported", []],
    ["이 주식 매수해도 돼?", "unsupported", []],
    ["안녕", "unsupported", []],
  ])("%s", (q, intent, itemIds) => expect(parseQuestion(q)).toEqual({ intent, itemIds }));
});

describe("answerQuestion", () => {
  it("항목 질문에 두 금액과 차액을 답한다", () => {
    const r = ask("normal", "영업이익 얼마나 바뀌었어?");
    expect(r.answer).toBe("영업이익: 12,400백만원 → 9,800백만원, −26억원 (−20.97%)");
  });

  it("가장 큰 차액의 항목을 답한다", () => {
    expect(ask("normal", "가장 크게 바뀐 항목은?").itemIds).toEqual(["operatingIncome"]);
  });

  it.each(["영업이익 얼마나 바뀌었어?", "가장 크게 바뀐 항목은?", "왜 정정했어?", "두 공시 기준이 같아?", "요약해줘"])(
    "보류 상태에서는 보류 사유로 시작한다: %s",
    (q) => {
      for (const id of ["scope", "period"]) {
        const r = ask(id, q);
        expect(r.status).toBe("held");
        expect(r.answer.startsWith("원공시는 ")).toBe(true);
        expect(r.answer).not.toMatch(/[+−]\d|%/);
      }
    },
  );
});

describe("formatWon", () => {
  it.each([
    [-7_160_000_000n, "−71.6억원"],
    [100_000_000n, "+1억원"],
    [1_000_000n, "+100만원"],
    [500n, "+500원"],
    [0n, "0원"],
  ])("%s", (won, text) => expect(formatWon(won, { sign: true })).toBe(text));
});

describe("에이전트용 JSON과 API", () => {
  it("보류 결과의 delta는 null이고 사유가 항목보다 먼저 나온다", () => {
    for (const id of ["scope", "period"]) {
      const json = JSON.stringify(toAgentOutput(findSample(id)!, "영업이익 차이는?"));
      expect(json).not.toMatch(/amount|changePct/);
      expect(json.indexOf('"reason"')).toBeLessThan(json.indexOf('"items"'));
    }
  });

  it("GET /api/compare", async () => {
    const ok = await GET(new Request("http://test/api/compare?sample=normal")).json();
    expect(ok).toMatchObject({ comparable: true, isSampleData: true });
    expect(ok.delta.operatingIncome.amount).toBe("-2600000000");
    expect(GET(new Request("http://test/api/compare?sample=nope")).status).toBe(404);
  });

  it("POST /api/query", async () => {
    const post = (body: string) => POST(new Request("http://test/api/query", { method: "POST", body }));
    const held = await (await post(JSON.stringify({ sample: "scope", question: "영업이익은?" }))).json();
    expect(held).toMatchObject({ comparable: false, query: { intent: "item", status: "held" } });
    const named = await (await post(JSON.stringify({ question: "B기업 영업이익은?" }))).json();
    expect(named.sampleId).toBe("unit");
    expect((await post("{잘못된 JSON")).status).toBe(400);
    expect((await post(JSON.stringify({ sample: "scope", question: " " }))).status).toBe(400);
    expect((await post(JSON.stringify({ sample: "nope", question: "매출은?" }))).status).toBe(404);
  });
});
