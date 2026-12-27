import type {
  Basis, DiffResult, Filing, HeldItem, HeldValue, HoldReason, ItemDiff, Scope, SideValue, Unit,
} from "./types";

const UNIT_WON: Record<Unit, bigint> = {
  원: 1n,
  천원: 1_000n,
  백만원: 1_000_000n,
  억원: 100_000_000n,
};

export const SCOPE_LABEL: Record<Scope, string> = { separate: "별도", consolidated: "연결" };

export function describePeriod(b: Basis): string | null {
  if (b.periodType === null) return null;
  if (b.periodType === "annual") return "연간";
  if (b.periodType === "quarter") return "분기(3개월)";
  if (!b.periodStart || !b.periodEnd) return "누적";
  const month = (d: string) => Number(d.slice(0, 4)) * 12 + Number(d.slice(5, 7));
  return `누적(${month(b.periodEnd) - month(b.periodStart) + 1}개월)`;
}

const abs = (n: bigint) => (n < 0n ? -n : n);

function parseAmount(raw: string, unit: Unit): { won: bigint; resolution: bigint } {
  const text = raw.replace(/[,\s]/g, "");
  // 공시에서는 음수를 (1,234), △1,234, -1,234로 적는다.
  const m = /^(?:\((\d+)(?:\.(\d+))?\)|([-△▲]?)(\d+)(?:\.(\d+))?)$/.exec(text);
  if (!m) throw new Error(`금액을 읽을 수 없습니다: "${raw}"`);
  const negative = m[1] !== undefined || Boolean(m[3]);
  const fraction = m[2] ?? m[5] ?? "";
  const scaled = BigInt((m[1] ?? m[4] ?? "") + fraction) * UNIT_WON[unit];
  const divisor = 10n ** BigInt(fraction.length);
  if (scaled % divisor !== 0n) throw new Error(`1원보다 작은 금액입니다: "${raw}${unit}"`);
  const won = scaled / divisor;
  const resolution = UNIT_WON[unit] / divisor;
  return { won: negative ? -won : won, resolution: resolution > 0n ? resolution : 1n };
}

/** 표시 금액을 원 단위 정수로 바꾼다. */
export const toWon = (raw: string, unit: Unit): bigint => parseAmount(raw, unit).won;

/** 숫자를 읽기 전에 두 공시의 기준부터 대조한다. 빈 배열이면 비교할 수 있다. */
export function checkBasis(a: Basis, b: Basis): HoldReason[] {
  const reasons: HoldReason[] = [];

  const check = (
    name: string,
    same: boolean,
    left: string | null,
    right: string | null,
    mismatch: Pick<HoldReason, "code" | "explanation" | "resolution">,
  ) => {
    if (left === null || right === null) {
      reasons.push({
        code: "BASIS_UNKNOWN",
        message: `${name}을 확인하지 못해 차액 계산을 보류했습니다.`,
        explanation: "같은 기준인지 판단할 수 없습니다.",
        original: left ?? "확인 안 됨",
        revised: right ?? "확인 안 됨",
        resolution: `두 공시 원문에서 ${name}을 확인해 주세요.`,
      });
    } else if (!same) {
      reasons.push({
        ...mismatch,
        message: `원공시는 ${left} 기준, 정정본은 ${right} 기준이므로 차액 계산을 보류했습니다.`,
        original: left,
        revised: right,
      });
    }
  };

  check("재무제표 기준", a.scope === b.scope, a.scope && SCOPE_LABEL[a.scope], b.scope && SCOPE_LABEL[b.scope], {
    code: "SCOPE_MISMATCH",
    explanation:
      "별도와 연결은 합산하는 회사 범위가 다릅니다. 두 금액의 차이는 정정 효과가 아니라 종속회사 포함 여부에서도 생깁니다.",
    resolution: "같은 범위(별도끼리 또는 연결끼리)의 재무제표가 필요합니다.",
  });
  check("회계 기간", a.periodType === b.periodType, describePeriod(a), describePeriod(b), {
    code: "PERIOD_TYPE_MISMATCH",
    explanation: "집계한 기간의 길이가 다릅니다. 두 금액의 차이에는 다른 기간의 실적이 섞입니다.",
    resolution: "같은 기간 기준(분기끼리 또는 누적끼리)의 금액이 필요합니다.",
  });
  // 기간 종류가 다르면 날짜도 당연히 다르므로 같은 문제를 두 번 알리지 않는다.
  if (a.periodType !== null && a.periodType === b.periodType) {
    const range = (x: Basis) =>
      x.periodStart && x.periodEnd ? `${x.periodStart} ~ ${x.periodEnd}` : null;
    check("대상 기간", range(a) === range(b), range(a), range(b), {
      code: "PERIOD_RANGE_MISMATCH",
      explanation: "두 공시가 가리키는 기간이 다릅니다.",
      resolution: "대상 기간이 같은 공시를 골라 주세요.",
    });
  }
  check("표시 통화", a.currency === b.currency, a.currency, b.currency, {
    code: "CURRENCY_MISMATCH",
    explanation: "두 공시의 표시 통화가 다릅니다.",
    resolution: "같은 통화로 표시된 금액이 필요합니다.",
  });
  return reasons;
}

function diffItem(
  id: string, label: string, original: SideValue, revised: SideValue, toleranceWon: bigint,
): ItemDiff {
  const diffWon = revised.won - original.won;
  const flipped = (original.won > 0n && revised.won < 0n) || (original.won < 0n && revised.won > 0n);
  const kind =
    diffWon === 0n ? "unchanged" : abs(diffWon) < toleranceWon ? "within_rounding" : "changed";
  return {
    id, label, kind, original, revised, diffWon, toleranceWon,
    changePct:
      original.won === 0n || flipped
        ? null
        : Math.round((Number(diffWon) / Number(abs(original.won))) * 10_000) / 100,
    signFlip: flipped ? (revised.won > 0n ? "흑자전환" : "적자전환") : null,
  };
}

/** 단위가 다른 것은 맞추면 되지만, 단위를 모르면 맞출 수 없다. */
function checkUnit(a: Filing, b: Filing): HoldReason[] {
  if (a.unit !== null && b.unit !== null) return [];
  return [{
    code: "UNIT_UNKNOWN",
    message: "금액 단위를 확인하지 못해 차액 계산을 보류했습니다.",
    explanation: "단위를 모르면 두 금액을 같은 단위로 맞출 수 없습니다.",
    original: a.unit ?? "확인 안 됨",
    revised: b.unit ?? "확인 안 됨",
    resolution: "두 공시 원문에서 원화 금액 단위를 확인해 주세요.",
  }];
}

/**
 * 원공시와 정정본을 비교한다.
 * 기준이 하나라도 다르거나 확인되지 않으면 뺄셈을 하지 않고 보류 사유를 돌려준다.
 */
export function diffFilings(original: Filing, revised: Filing): DiffResult {
  const holdReasons = [...checkBasis(original.basis, revised.basis), ...checkUnit(original, revised)];
  const ids = [...new Set([...original.items, ...revised.items].map((i) => i.id))];
  const itemOf = (f: Filing, id: string) => f.items.find((i) => i.id === id);
  const labelOf = (id: string) => (itemOf(revised, id) ?? itemOf(original, id))!.label;

  if (holdReasons.length > 0 || original.unit === null || revised.unit === null) {
    const held = (f: Filing, id: string): HeldValue | null => {
      const raw = itemOf(f, id)?.value;
      if (raw === undefined) return null;
      return f.unit === null ? { raw, unit: null, won: null } : { raw, unit: f.unit, won: toWon(raw, f.unit) };
    };
    const items: HeldItem[] = ids.map((id) => ({
      id, label: labelOf(id), original: held(original, id), revised: held(revised, id),
    }));
    return { status: "held", holdReasons, items };
  }

  const side = (f: Filing, unit: Unit, id: string) => {
    const raw = itemOf(f, id)?.value;
    if (raw === undefined) return null;
    const { won, resolution } = parseAmount(raw, unit);
    return { resolution, value: { raw, unit, won } };
  };
  const units = { original: original.unit, revised: revised.unit };

  return {
    status: "compared",
    unitNormalized: original.unit !== revised.unit,
    items: ids.map((id): ItemDiff => {
      const label = labelOf(id);
      const a = side(original, units.original, id);
      const b = side(revised, units.revised, id);
      if (!a) return { id, label, kind: "added", original: null, revised: b!.value };
      if (!b) return { id, label, kind: "removed", original: a.value, revised: null };
      // 자릿수가 같으면 표시된 차이가 곧 정정된 차이다. 다르면 더 거친 쪽의 한 눈금까지는
      // 반올림이나 절사로도 생길 수 있다.
      const coarser = a.resolution > b.resolution ? a.resolution : b.resolution;
      return diffItem(id, label, a.value, b.value, a.resolution === b.resolution ? 0n : coarser);
    }),
  };
}
