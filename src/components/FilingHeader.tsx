import { describeBasis } from "@/lib/format";
import type { Filing, RevisionPair } from "@/lib/types";

function Side({ name, filing }: { name: string; filing: Filing }) {
  return (
    <div className="py-3 sm:px-4 sm:first:pl-0">
      <dt className="text-sm text-muted">{name} · {filing.filedAt}</dt>
      <dd className="mt-1 font-semibold">{filing.title}</dd>
      <dd className="mt-1 text-sm">{describeBasis(filing.basis)}</dd>
      <dd className="text-sm">단위 {filing.unit ?? "확인 안 됨"} · 접수번호 {filing.receiptNo}</dd>
    </div>
  );
}

export function FilingHeader({ pair }: { pair: RevisionPair }) {
  return (
    <section aria-label="비교 대상 공시">
      <dl className="grid divide-rule border-y border-rule max-sm:divide-y sm:grid-cols-2 sm:divide-x">
        <Side name="원공시" filing={pair.original} />
        <Side name="정정본" filing={pair.revised} />
      </dl>
      <p className="mt-3 text-sm">
        <span className="text-muted">공시에 적힌 정정사유</span> {pair.statedReason}
      </p>
    </section>
  );
}
