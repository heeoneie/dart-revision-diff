import { describe, expect, it } from "vitest";
import { findCompanies, parseCorpCodes } from "@/lib/dart/corpCodes";
import { parseReport } from "@/lib/dart/document";
import { matchRevisionPairs } from "@/lib/dart/pairs";
import { annualHead, annualPeriods, corpXml, listRow, NODEMASON, originalXml, report, revisedXml, statement } from "./fixtures";

const values = (s?: { items: { id: string; value: string }[] }) => Object.fromEntries(s!.items.map((i) => [i.id, i.value]));
const of = (xml: string, scope: string | null) => parseReport(xml).statements.find((s) => s.basis.scope === scope);

describe("parseReport", () => {
  it("연결과 별도 손익계산서의 당기 금액을 각각 읽는다", () => {
    expect(parseReport(originalXml).corpCode).toBe(NODEMASON.corpCode);
    expect(values(of(originalXml, "consolidated"))).toEqual({
      revenue: "21,650,735,678", operatingIncome: "28,915,427", netIncome: "(1,141,808,964)",
    });
    expect(values(of(originalXml, "separate")).operatingIncome).toBe("269,384,251");
  });

  it("기준, 단위, 원문 줄을 함께 남긴다", () => {
    const s = of(originalXml, "consolidated")!;
    expect(s.unit).toBe("원");
    expect(s.basis).toEqual({
      scope: "consolidated", periodType: "annual", periodStart: "2024-01-01", periodEnd: "2024-12-31", currency: "KRW",
    });
    expect(s.items[1]!.excerpt).toBe("영업이익(손실)  28,915,427");
    expect(s.excerptHeader).toMatchObject({ section: "2-2. 연결 포괄손익계산서", unit: "(단위 : 원)" });
  });

  it("정정신고에 실린 정정 전 표를 본문으로 착각하지 않는다", () => {
    expect(values(of(revisedXml, "consolidated")).operatingIncome).toBe("(190,143,795)");
  });

  it("정정사유를 중복 없이 읽는다", () => {
    expect(parseReport(revisedXml).correctionReasons).toEqual(["정정기재"]);
    expect(parseReport(originalXml).correctionReasons).toEqual([]);
  });

  const quarter = (head: string, rows: [string, ...string[]][], unit = "백만원") =>
    report(statement({
      toc: "2-2. 연결 포괄손익계산서", title: "연결 포괄손익계산서", unit, head, rows,
      periods: ["제 75 기 3분기 2026.01.01 부터 2026.09.30 까지", "제 74 기 3분기 2025.01.01 부터 2025.09.30 까지"],
    }));

  it("분기보고서에 3개월과 누적이 함께 있으면 누적을 읽고 주석 번호를 무시한다", () => {
    const s = of(quarter(
      `<TR><TH ROWSPAN="2">　</TH><TH COLSPAN="2">제 75 기 3분기</TH><TH COLSPAN="2">제 74 기 3분기</TH></TR><TR><TH>3개월</TH><TH>누적</TH><TH>3개월</TH><TH>누적</TH></TR>`,
      [["매출액 (주5,29,33)", "16,768,593", "63,690,339", "16,286,414", "50,276,269"], ["영업이익 (주5)", "368,234", "3,960,156", "1", "2"], ["분기순이익", "10", "20", "30", "40"]],
    ), "consolidated")!;
    expect(values(s)).toEqual({ revenue: "63,690,339", operatingIncome: "3,960,156", netIncome: "20" });
    expect(s.basis).toMatchObject({ periodType: "cumulative", periodStart: "2026-01-01", periodEnd: "2026-09-30" });
  });

  it("3개월 금액만 있으면 분기 기준으로 읽는다", () => {
    const s = of(quarter(
      `<TR><TH ROWSPAN="2">　</TH><TH>제 75 기 3분기</TH></TR><TR><TH>3개월</TH></TR>`,
      [["Ⅰ. 영업수익", "100"], ["영업이익", "10"]],
    ), "consolidated")!;
    expect(values(s)).toEqual({ revenue: "100", operatingIncome: "10" });
    expect(s.basis).toMatchObject({ periodType: "quarter", periodStart: "2026-07-01", periodEnd: "2026-09-30" });
  });

  it.each([["USD", "USD"], ["천USD", "USD"], ["주", null]])("단위가 %s이면 추측하지 않는다", (unit, currency) => {
    const s = of(quarter("<TR><TH>　</TH><TH>누적</TH></TR>", [["매출액", "1"], ["영업이익", "1"]], unit), "consolidated")!;
    expect(s.unit).toBeNull();
    expect(s.basis.currency).toBe(currency);
  });

  it("값이 비었거나 손실만 적힌 줄의 양수는 읽지 않는다", () => {
    const xml = report(statement({
      toc: "4-2. 손익계산서", title: "손익계산서", periods: annualPeriods, unit: "원", head: annualHead,
      rows: [["매출액", "100", "90"], ["영업손실", "30", "20"], ["당기순이익", "-", "5"]],
    }));
    expect(values(of(xml, "separate"))).toEqual({ revenue: "100" });
  });

  it("주석 열이 있어도 당기 열을 고른다", () => {
    const xml = report(statement({
      toc: "4-2. 손익계산서", title: "손익계산서", periods: annualPeriods, unit: "원",
      head: "<TR><TH>과목</TH><TH>주석</TH><TH>제 12 기</TH><TH>제 11 기</TH></TR>",
      rows: [["매출액", "25", "100", "90"], ["영업이익", "", "30", "20"]],
    }));
    expect(values(of(xml, "separate"))).toEqual({ revenue: "100", operatingIncome: "30" });
  });

  it("실제 공시에서 확인한 항목 이름과 자체 닫힘 태그를 읽는다", () => {
    const xml = report(statement({
      toc: "4-2. 손익계산서", title: "손익계산서", periods: annualPeriods, unit: "원", head: annualHead.replace("<TH>　</TH>", "<TH/>"),
      rows: [["수익", "100", "90"], ["Ⅹ．분기순이익(손실)", "30", "20"]],
    }));
    expect(values(of(xml, "separate"))).toEqual({ revenue: "100", netIncome: "30" });
    const reasons = parseReport(report("<TABLE><TR><TD>정정사유</TD></TR><TR><TD>XBRL 상의<BR/>오기 정정</TD></TR></TABLE>")).correctionReasons;
    expect(reasons).toEqual(["XBRL 상의 오기 정정"]);
  });

  it("순이익을 분기손익으로 적은 표도 읽고, 비슷한 다른 줄과 섞지 않는다", () => {
    const xml = report(statement({
      toc: "4-2. 손익계산서", title: "손익계산서", periods: annualPeriods, unit: "원", head: annualHead,
      rows: [["매출액", "100", "90"], ["분기손익", "30", "20"], ["당기손익으로 재분류되는 항목", "7", "6"]],
    }));
    expect(values(of(xml, "separate"))).toEqual({ revenue: "100", netIncome: "30" });
  });

  it("손익계산서가 없으면 빈 목록", () => expect(parseReport(report("<P>본문</P>")).statements).toEqual([]));
});

describe("회사 찾기", () => {
  const corps = parseCorpCodes(corpXml);
  it("상장사만 남기고 엔티티를 푼다", () => expect(corps.map((c) => c.name)).toEqual(["노드메이슨", "삼성전자", "삼성&파트너스"]));
  it.each([["삼성전자", ["삼성전자"]], ["005930", ["삼성전자"]], ["(주)삼성전자 ", ["삼성전자"]], ["삼성", ["삼성전자", "삼성&파트너스"]], ["없는회사", []], [" ", []]])(
    "%j", (q, names) => expect(findCompanies(corps, q).map((c) => c.name)).toEqual(names));
});

describe("matchRevisionPairs", () => {
  const rows = [
    listRow("[기재정정]사업보고서 (2024.12)", "20250828000839"),
    listRow("[첨부추가]사업보고서 (2024.12)", "20250401000001"),
    listRow("분기보고서 (2025.03)", "20250515000001"),
    listRow("사업보고서 (2024.12)", "20250318001317"),
    listRow("[기재정정]사업보고서 (2023.12)", "20250901000001"),
  ];
  it("같은 보고서의 직전 제출본과 묶고 첨부 정정은 건너뛴다", () => {
    expect(matchRevisionPairs(rows, "20240101")).toEqual([{
      id: "20250318001317-20250828000839", reportName: "사업보고서 (2024.12)",
      original: { receiptNo: "20250318001317", title: "사업보고서 (2024.12)", filedAt: "2025-03-18", isRevision: false },
      revised: { receiptNo: "20250828000839", title: "[기재정정]사업보고서 (2024.12)", filedAt: "2025-08-28", isRevision: true },
    }]);
  });
  it("정정이 여러 번이면 각각 바로 앞 제출본과 묶고 최신을 먼저 보여준다", () => {
    const pairs = matchRevisionPairs([...rows, listRow("[기재정정]사업보고서 (2024.12)", "20251001000001")], "20240101");
    expect(pairs.map((p) => p.id)).toEqual(["20250828000839-20251001000001", "20250318001317-20250828000839"]);
    expect(pairs[0]!.original.isRevision).toBe(true);
  });
  it("원공시 제목에 [첨부추가]가 붙어 있어도 원공시로 쓴다", () => {
    const pairs = matchRevisionPairs([
      listRow("[기재정정]반기보고서 (2026.06)", "20261119000220"),
      listRow("[첨부추가]반기보고서 (2026.06)", "20260814002427"),
    ], "20240101");
    expect(pairs.map((p) => p.id)).toEqual(["20260814002427-20261119000220"]);
  });
  it("기준일 전의 정정은 뺀다", () => expect(matchRevisionPairs(rows, "20250829")).toEqual([]));
});
