import { formatPct, formatWon } from "@/lib/format";
import type { DiffResult, ItemDiff, SideValue } from "@/lib/types";

const Amount = ({ v, struck = false, won = false }: { v: SideValue | null; struck?: boolean; won?: boolean }) =>
  v ? (
    <>
      <span className={struck ? "line-through decoration-proof decoration-2" : ""}>{v.raw}</span>
      <span className="ml-0.5 text-xs text-muted">{v.unit}</span>
      {won && <span className="block text-xs text-muted">= {formatWon(v.won)}</span>}
    </>
  ) : (
    <span className="text-muted">기재 없음</span>
  );

function Change({ item }: { item: ItemDiff }) {
  switch (item.kind) {
    case "added":
      return <>새로 기재됨</>;
    case "removed":
      return <>정정본에서 빠짐</>;
    case "unchanged":
      return <span className="text-muted">변동 없음</span>;
    case "within_rounding":
      return <span className="text-muted">표시 단위 차이 이내</span>;
    case "changed":
      return (
        <>
          <span className="block font-bold text-proof">{formatWon(item.diffWon, { sign: true })}</span>
          <span className="block text-sm">
            {item.signFlip ?? (item.changePct === null ? "증감률 계산 불가" : formatPct(item.changePct))}
          </span>
          {item.toleranceWon > 0n && (
            <span className="block text-xs text-muted">오차 최대 {formatWon(item.toleranceWon)}</span>
          )}
        </>
      );
  }
}

export function DiffTable({ diff }: { diff: DiffResult }) {
  const held = diff.status === "held";
  const normalized = diff.status === "compared" && diff.unitNormalized;
  const cell = "py-3 pl-3 text-right align-top tabular-nums";
  return (
    <div className="overflow-x-auto">
      <table data-testid="diff-table" className="w-full border-collapse max-sm:text-sm">
        <caption className="sr-only">
          {held ? "공시별 기재 금액 (차액 계산 안 함)" : "원공시와 정정본의 항목별 차액"}
        </caption>
        <thead>
          <tr className="border-b-2 border-ink text-sm">
            <th scope="col" className="py-2 text-left">항목</th>
            <th scope="col" className="py-2 pl-3 text-right">원공시</th>
            <th scope="col" className="py-2 pl-3 text-right">정정본</th>
            <th scope="col" className="py-2 pl-3 text-right">차액</th>
          </tr>
        </thead>
        <tbody>
          {diff.status === "held"
            ? diff.items.map((i) => (
                <tr key={i.id} data-item={i.id} className="border-b border-rule">
                  <th scope="row" className="py-3 text-left align-top font-medium">{i.label}</th>
                  <td className={cell}><Amount v={i.original} /></td>
                  <td className={cell}><Amount v={i.revised} /></td>
                  <td className={`${cell} font-semibold text-hold`}>계산 보류</td>
                </tr>
              ))
            : diff.items.map((i) => (
                <tr key={i.id} data-item={i.id} className="border-b border-rule">
                  <th scope="row" className="py-3 text-left align-top font-medium">{i.label}</th>
                  <td className={cell}><Amount v={i.original} struck={i.kind === "changed" || i.kind === "removed"} won={normalized} /></td>
                  <td className={cell}><Amount v={i.revised} won={normalized} /></td>
                  <td className={cell}><Change item={i} /></td>
                </tr>
              ))}
        </tbody>
      </table>
    </div>
  );
}
