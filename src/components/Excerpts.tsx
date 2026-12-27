import type { DiffResult, Filing, RevisionPair } from "@/lib/types";

/** 바뀐 금액, 또는 보류의 원인이 된 기준 문구만 강조한다. */
function highlights(diff: DiffResult): Set<string> {
  if (diff.status === "compared")
    return new Set(diff.items.filter((i) => i.kind !== "unchanged" && i.kind !== "within_rounding").map((i) => i.id));
  const codes = diff.holdReasons.map((r) => r.code);
  return new Set([
    ...(codes.includes("SCOPE_MISMATCH") ? ["statement"] : []),
    ...(codes.some((c) => c.startsWith("PERIOD_")) ? ["period"] : []),
  ]);
}

const Mark = ({ children }: { children: React.ReactNode }) => (
  <mark className="bg-hold-bg px-0.5 font-bold text-proof">{children}</mark>
);

function Side({ name, side, filing, marked }: {
  name: string; side: "original" | "revised"; filing: Filing; marked: Set<string>;
}) {
  const h = filing.excerptHeader;
  return (
    <figure data-testid={`excerpt-${side}`} className="min-w-0 rounded border border-rule bg-white p-4">
      <figcaption className="text-sm text-muted">{name} · {h.section}</figcaption>
      <p className="mt-3 text-center font-bold">{marked.has("statement") ? <Mark>{h.statement}</Mark> : h.statement}</p>
      <p className="mt-1 text-center text-sm">{marked.has("period") ? <Mark>{h.period}</Mark> : h.period}</p>
      <p className="mt-2 text-right text-sm">{h.unit}</p>
      <ul className="mt-1 border-t border-ink text-sm">
        {filing.items.map((i) => {
          const [before = "", after = ""] = i.excerpt.split(i.value);
          return (
            <li key={i.id} className="border-b border-rule py-2 tabular-nums">
              {before}{marked.has(i.id) ? <Mark>{i.value}</Mark> : i.value}{after}
            </li>
          );
        })}
      </ul>
    </figure>
  );
}

export function Excerpts({ pair, diff }: { pair: RevisionPair; diff: DiffResult }) {
  const marked = highlights(diff);
  return (
    <section aria-label="원문 발췌">
      <h3 className="font-bold">{pair.source === "sample" ? "근거 원문 (가상 문서)" : "근거 원문 발췌"}</h3>
      <div className="mt-3 grid gap-4 sm:grid-cols-2">
        <Side name="원공시" side="original" filing={pair.original} marked={marked} />
        <Side name="정정본" side="revised" filing={pair.revised} marked={marked} />
      </div>
    </section>
  );
}
