export type Unit = "원" | "천원" | "백만원" | "억원";
export type Scope = "separate" | "consolidated";
export type PeriodType = "quarter" | "cumulative" | "annual";

/** 금액의 비교 기준. null은 공시에서 확인하지 못했다는 뜻이다. */
export interface Basis {
  scope: Scope | null;
  periodType: PeriodType | null;
  periodStart: string | null;
  periodEnd: string | null;
  currency: string | null;
}

export interface LineItem {
  id: string;
  label: string;
  /** 공시에 적힌 그대로의 숫자. 부동소수 오차를 피하려고 문자열로 둔다. */
  value: string;
  /** 이 금액이 적힌 원문 줄 */
  excerpt: string;
}

/** 발췌한 표의 머리글. 비교 기준을 판단한 근거다. */
export interface ExcerptHeader {
  section: string;
  statement: string;
  period: string;
  unit: string;
}

export interface Filing {
  receiptNo: string;
  title: string;
  /** YYYY-MM-DD HH:mm (한국 시각). 실제 공시는 접수일만 알 수 있어 YYYY-MM-DD */
  filedAt: string;
  /** DART 뷰어 주소. 샘플에는 없다. */
  url?: string;
  basis: Basis;
  /** null은 단위를 확인하지 못했다는 뜻이다. */
  unit: Unit | null;
  excerptHeader: ExcerptHeader;
  items: LineItem[];
}

export interface RevisionPair {
  id: string;
  source: "sample" | "opendart";
  /** 샘플의 케이스 이름. 실제 공시는 null */
  caseLabel: string | null;
  company: string;
  topic: string;
  /** 정정신고서에 적힌 정정사유 */
  statedReason: string;
  /** 원문을 읽으면서 확인하지 못한 것 */
  warnings?: string[];
  original: Filing;
  revised: Filing;
}

export type HoldCode =
  | "SCOPE_MISMATCH"
  | "PERIOD_TYPE_MISMATCH"
  | "PERIOD_RANGE_MISMATCH"
  | "CURRENCY_MISMATCH"
  | "BASIS_UNKNOWN"
  | "UNIT_UNKNOWN";

export interface HoldReason {
  code: HoldCode;
  /** 보류했다는 결론과 근거 한 문장 */
  message: string;
  /** 기준이 다르면 왜 비교할 수 없는지 */
  explanation: string;
  original: string;
  revised: string;
  /** 비교를 다시 하려면 필요한 자료 */
  resolution: string;
}

export interface SideValue {
  raw: string;
  unit: Unit;
  won: bigint;
}

export type ItemDiff =
  | {
      id: string;
      label: string;
      kind: "changed" | "unchanged" | "within_rounding";
      original: SideValue;
      revised: SideValue;
      diffWon: bigint;
      /** 원공시 금액이 0이거나 부호가 바뀌면 증감률은 의미가 없어 null */
      changePct: number | null;
      signFlip: "흑자전환" | "적자전환" | null;
      /** 표시 단위가 서로 다를 때 차액에 섞일 수 있는 최대 오차. 같으면 0 */
      toleranceWon: bigint;
    }
  | { id: string; label: string; kind: "added"; original: null; revised: SideValue }
  | { id: string; label: string; kind: "removed"; original: SideValue; revised: null };

/** 보류 상태의 금액. 단위를 모르면 원 단위로 바꿀 수 없다. */
export type HeldValue = SideValue | { raw: string; unit: null; won: null };

/** 보류 결과의 항목. 차액 필드가 타입에 아예 없다. */
export interface HeldItem {
  id: string;
  label: string;
  original: HeldValue | null;
  revised: HeldValue | null;
}

export type DiffResult =
  | { status: "held"; holdReasons: HoldReason[]; items: HeldItem[] }
  | { status: "compared"; unitNormalized: boolean; items: ItemDiff[] };
