import type { Basis, Filing, LineItem, RevisionPair, Unit } from "./types";

const items = (revenue: string, operatingIncome: string, netIncome: string): LineItem[] =>
  [
    { id: "revenue", label: "매출액", value: revenue },
    { id: "operatingIncome", label: "영업이익", value: operatingIncome },
    { id: "netIncome", label: "당기순이익", value: netIncome },
  ].map((i) => ({ ...i, excerpt: `${i.label}  ${i.value}` }));

const header = (statement: string, period: string, unit: Unit): Filing["excerptHeader"] => ({
  section: "III. 재무에 관한 사항", statement, period, unit: `(단위 : ${unit})`,
});

const annual2025: Basis = {
  scope: "consolidated", periodType: "annual",
  periodStart: "2025-01-01", periodEnd: "2025-12-31", currency: "KRW",
};
const q3: Basis = {
  scope: "consolidated", periodType: "quarter",
  periodStart: "2026-07-01", periodEnd: "2026-09-30", currency: "KRW",
};
const YEAR = "2025.01.01부터 2025.12.31까지";

/** 회사명, 접수번호, 금액, 원문 발췌는 모두 지어낸 값이다. 실제 공시가 아니다. */
export const SAMPLES: RevisionPair[] = [
  {
    id: "normal", source: "sample", caseLabel: "케이스 A", company: "가온전자", topic: "같은 기준의 정정",
    statedReason: "재고자산 평가손실 추가 반영",
    original: {
      receiptNo: "SAMPLE-0001", title: "사업보고서 (2025.12)", filedAt: "2026-03-18 16:42",
      basis: annual2025, unit: "백만원", excerptHeader: header("연결 손익계산서", YEAR, "백만원"),
      items: items("184,300", "12,400", "9,310"),
    },
    revised: {
      receiptNo: "SAMPLE-0002", title: "[기재정정] 사업보고서 (2025.12)", filedAt: "2026-04-09 17:15",
      basis: annual2025, unit: "백만원", excerptHeader: header("연결 손익계산서", YEAR, "백만원"),
      items: items("184,300", "9,800", "7,282"),
    },
  },
  {
    id: "unit", source: "sample", caseLabel: "케이스 B", company: "한빛식품", topic: "백만원에서 억원으로 단위 변경",
    statedReason: "매출채권 손실충당금 과소 계상 정정 및 표시 단위 변경",
    original: {
      receiptNo: "SAMPLE-0003", title: "사업보고서 (2025.12)", filedAt: "2026-03-20 15:58",
      basis: annual2025, unit: "백만원", excerptHeader: header("연결 손익계산서", YEAR, "백만원"),
      items: items("452,318", "23,876", "17,542"),
    },
    revised: {
      receiptNo: "SAMPLE-0004", title: "[기재정정] 사업보고서 (2025.12)", filedAt: "2026-04-15 16:20",
      basis: annual2025, unit: "억원", excerptHeader: header("연결 손익계산서", YEAR, "억원"),
      items: items("4,523", "214", "156"),
    },
  },
  {
    id: "scope", source: "sample", caseLabel: "케이스 C", company: "도담바이오", topic: "별도와 연결 기준 불일치",
    statedReason: "종속회사 편입에 따른 연결재무제표 기준 재작성",
    original: {
      receiptNo: "SAMPLE-0005", title: "사업보고서 (2025.12)", filedAt: "2026-03-23 17:31",
      basis: { ...annual2025, scope: "separate" }, unit: "백만원",
      excerptHeader: header("별도 손익계산서", YEAR, "백만원"),
      items: items("86,240", "5,130", "3,870"),
    },
    revised: {
      receiptNo: "SAMPLE-0006", title: "[기재정정] 사업보고서 (2025.12)", filedAt: "2026-05-06 16:05",
      basis: annual2025, unit: "백만원", excerptHeader: header("연결 손익계산서", YEAR, "백만원"),
      items: items("131,780", "2,460", "1,190"),
    },
  },
  {
    id: "period", source: "sample", caseLabel: "케이스 D", company: "누리물류", topic: "분기와 누적 기간 불일치",
    statedReason: "손익 항목 기재 기간 정정 (3개월에서 누적으로)",
    original: {
      receiptNo: "SAMPLE-0007", title: "분기보고서 (2026.09)", filedAt: "2026-11-13 16:49",
      basis: q3, unit: "백만원",
      excerptHeader: header("연결 손익계산서", "3분기 3개월 (2026.07.01부터 2026.09.30까지)", "백만원"),
      items: items("74,210", "3,980", "2,850"),
    },
    revised: {
      receiptNo: "SAMPLE-0008", title: "[기재정정] 분기보고서 (2026.09)", filedAt: "2026-11-27 17:02",
      basis: { ...q3, periodType: "cumulative", periodStart: "2026-01-01" }, unit: "백만원",
      excerptHeader: header("연결 손익계산서", "3분기 누적 (2026.01.01부터 2026.09.30까지)", "백만원"),
      items: items("215,640", "11,720", "8,430"),
    },
  },
];

export const findSample = (id: string): RevisionPair | undefined => SAMPLES.find((s) => s.id === id);
