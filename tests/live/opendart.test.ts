import { existsSync } from "node:fs";
import { expect, it } from "vitest";
import { loadComparison, search } from "@/lib/dart/service";

if (existsSync(".env.local")) process.loadEnvFile(".env.local");

// 실제 OpenDART를 부른다. 정답은 DART 공개 뷰어에서 눈으로 확인한 금액이다.
it.skipIf(!process.env.OPENDART_API_KEY)("노드메이슨 2024년 사업보고서의 정정 전후 금액을 읽는다", { timeout: 90_000 }, async () => {
  const { company, pairs } = await search({ q: "노드메이슨" });
  const ref = pairs.find((p) => p.revised.receiptNo === "20250828000839");
  expect(ref?.original.receiptNo).toBe("20250318001317");
  const pair = await loadComparison(company!.corpCode, ref!.original.receiptNo, ref!.revised.receiptNo, "consolidated");
  const values = (f: typeof pair.original) => f.items.map((i) => i.value);
  expect(pair.original.unit).toBe("원");
  expect(values(pair.original)).toEqual(["21,650,735,678", "28,915,427", "(1,141,808,964)"]);
  expect(values(pair.revised)).toEqual(["21,482,889,038", "(190,143,795)", "(1,309,655,604)"]);
});
