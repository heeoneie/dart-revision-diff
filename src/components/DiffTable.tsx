import { formatPct, formatWon } from "@/lib/format";
import type { DiffResult, HeldValue, ItemDiff } from "@/lib/types";

const Amount = ({ v, struck = false, won = false }: { v: HeldValue | null; struck?: boolean; won?: boolean }) =>
  v ? (
    <>
      <span className={struck ? "line-through decoration-proof decoration-2" : ""}>{v.raw}</span>
      <span className="ml-0.5 text-xs text-muted">{v.unit ?? "단위 불명"}</span>
      {won && v.won !== null && <span className="block text-xs text-muted">= {formatWon(v.won)}</span>}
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

const SourceLink = ({ url, label }: { url: string | undefined; label: string }) =>
  url ? (
    <a href={url} target="_blank" rel="noreferrer" aria-label={`${label} DART 원문`} className="block text-xs text-muted underline underline-offset-2">
      원문
    </a>
  ) : null;

export function DiffTable({ diff, urls }: {
  diff: DiffResult;
  urls: { original: string | undefined; revised: string | undefined };
}) {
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
          <tr className="border-b-2 border-ink text-sm max-sm:grid max-sm:grid-cols-2">
            <th scope="col" className="py-2 text-left max-sm:sr-only">항목</th>
            <th scope="col" className="py-2 pl-3 text-right">원공시</th>
            <th scope="col" className="py-2 pl-3 text-right">정정본</th>
            <th scope="col" className="py-2 pl-3 text-right max-sm:col-span-2 max-sm:pt-0">차액</th>
          </tr>
        </thead>
        <tbody>
          {diff.status === "held"
            ? diff.items.map((i) => (
                <tr key={i.id} data-item={i.id} className="border-b border-rule max-sm:grid max-sm:grid-cols-2">
                  <th scope="row" className="py-3 text-left max-sm:col-span-2 max-sm:pb-0 align-top font-medium">{i.label}</th>
                  <td className={cell}><Amount v={i.original} /><SourceLink url={urls.original} label={`${i.label} 원공시`} /></td>
                  <td className={cell}><Amount v={i.revised} /><SourceLink url={urls.revised} label={`${i.label} 정정본`} /></td>
                  <td className={`${cell} font-semibold text-hold max-sm:col-span-2 max-sm:pt-0`}>계산 보류</td>
                </tr>
              ))
            : diff.items.map((i) => (
                <tr key={i.id} data-item={i.id} className="border-b border-rule max-sm:grid max-sm:grid-cols-2">
                  <th scope="row" className="py-3 text-left max-sm:col-span-2 max-sm:pb-0 align-top font-medium">{i.label}</th>
                  <td className={cell}><Amount v={i.original} struck={i.kind === "changed" || i.kind === "removed"} won={normalized} /><SourceLink url={urls.original} label={`${i.label} 원공시`} /></td>
                  <td className={cell}><Amount v={i.revised} won={normalized} /><SourceLink url={urls.revised} label={`${i.label} 정정본`} /></td>
                  <td className={`${cell} max-sm:col-span-2 max-sm:pt-0`}><Change item={i} /></td>
                </tr>
              ))}
        </tbody>
      </table>
    </div>
  );
}
