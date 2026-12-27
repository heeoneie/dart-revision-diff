import { describePeriod, SCOPE_LABEL } from "./diffEngine";
import type { Basis, HeldValue } from "./types";

/** 원 단위 정수를 억원으로 적는다. 1억원 미만은 만원 또는 원으로 내려간다. */
export function formatWon(won: bigint, opts: { sign?: boolean } = {}): string {
  const n = won < 0n ? -won : won;
  const prefix = won < 0n ? "−" : opts.sign && won > 0n ? "+" : "";
  const [base, unit] = n >= 100_000_000n ? [100_000_000n, "억원"] : n >= 10_000n ? [10_000n, "만원"] : [1n, "원"];
  const hundredths = (n * 100n + base / 2n) / base;
  const fraction = (hundredths % 100n).toString().padStart(2, "0").replace(/0+$/, "");
  const whole = (hundredths / 100n).toLocaleString("ko-KR");
  return `${prefix}${whole}${fraction && `.${fraction}`}${unit}`;
}

export function formatPct(pct: number): string {
  return `${pct > 0 ? "+" : pct < 0 ? "−" : ""}${Math.abs(pct)}%`;
}

export const formatSide = (v: HeldValue | null): string => (v ? `${v.raw}${v.unit ?? " (단위 확인 안 됨)"}` : "기재 없음");

export function describeBasis(b: Basis): string {
  const scope = b.scope ? SCOPE_LABEL[b.scope] : "범위 확인 안 됨";
  return `${scope} · ${describePeriod(b) ?? "기간 확인 안 됨"} · ${b.periodStart ?? "?"} ~ ${b.periodEnd ?? "?"}`;
}
