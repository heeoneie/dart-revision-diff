import type { HoldReason } from "@/lib/types";

export function HoldNotice({ reasons }: { reasons: HoldReason[] }) {
  return (
    <section
      data-testid="hold-notice"
      aria-label="비교 보류 사유"
      className="rounded border-2 border-hold bg-hold-bg p-5 text-hold"
    >
      <h3 className="inline-block rounded bg-hold px-2.5 py-1 text-sm font-bold text-white">비교 불가</h3>
      <ul className="mt-3 space-y-4">
        {reasons.map((r) => (
          <li key={`${r.code}-${r.message}`}>
            <p className="text-lg font-bold">{r.message}</p>
            <p className="mt-1">{r.explanation}</p>
            <p className="mt-1">{r.resolution}</p>
          </li>
        ))}
      </ul>
    </section>
  );
}
