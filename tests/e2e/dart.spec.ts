import { expect, test, type Page } from "@playwright/test";
import { toAgentOutput } from "../../src/lib/agentOutput";
import type { Filing, RevisionPair, Scope } from "../../src/lib/types";

// 노드메이슨 사업보고서(2024.12)의 공개된 연결 금액. 서버 응답만 흉내 낸다.
const ids = { corpCode: "00999999", original: "20250318001317", revised: "20250828000839" };
const filing = (no: string, title: string, filedAt: string, scope: Scope, values: [string, string, string]): Filing => ({
  receiptNo: no, title, filedAt, url: `https://dart.fss.or.kr/dsaf001/main.do?rcpNo=${no}`, unit: "원",
  basis: { scope, periodType: "annual", periodStart: "2024-01-01", periodEnd: "2024-12-31", currency: "KRW" },
  excerptHeader: { section: "포괄손익계산서", statement: "포괄손익계산서", period: "2024.01.01 부터 2024.12.31 까지", unit: "(단위 : 원)" },
  items: (["revenue", "operatingIncome", "netIncome"] as const).map((id, i) => ({
    id, label: ["매출액", "영업이익", "당기순이익"][i]!, value: values[i]!, excerpt: `항목  ${values[i]}`,
  })),
});
const pair = (originalScope: Scope): RevisionPair => ({
  id: `${ids.original}-${ids.revised}`, source: "opendart", caseLabel: null, company: "노드메이슨",
  topic: "사업보고서 (2024.12)", statedReason: "정정기재", warnings: [],
  original: filing(ids.original, "사업보고서 (2024.12)", "2025-03-18", originalScope, ["21,650,735,678", "28,915,427", "(1,141,808,964)"]),
  revised: filing(ids.revised, "[기재정정]사업보고서 (2024.12)", "2025-08-28", "consolidated", ["21,482,889,038", "(190,143,795)", "(1,309,655,604)"]),
});

async function mockDart(page: Page, originalScope: Scope = "consolidated", revenue?: string) {
  await page.route("**/api/dart/search?*", (r) => r.fulfill({ json: {
    company: { corpCode: ids.corpCode, name: "노드메이슨", stockCode: "999990" }, companies: [],
    pairs: [{
      id: `${ids.original}-${ids.revised}`, reportName: "사업보고서 (2024.12)",
      original: { receiptNo: ids.original, title: "사업보고서 (2024.12)", filedAt: "2025-03-18", isRevision: false },
      revised: { receiptNo: ids.revised, title: "[기재정정]사업보고서 (2024.12)", filedAt: "2025-08-28", isRevision: true },
    }],
  } }));
  const p = pair(originalScope);
  if (revenue)
    for (const f of [p.original, p.revised]) Object.assign(f.items[0]!, { value: revenue, excerpt: `매출액  ${revenue}` });
  await page.route("**/api/dart/compare?*", (r) => r.fulfill({ json: { ...toAgentOutput(p), engineInput: p } }));
}

const openDart = async (page: Page) => {
  await page.goto("/");
  await page.getByRole("button", { name: "실제 DART 공시 조회" }).click();
};
const searchFor = async (page: Page, name: string) => {
  await page.getByLabel("회사명 또는 종목코드").fill(name);
  await page.getByRole("button", { name: "검색", exact: true }).click();
};

test("실제 공시: 검색, 쌍 선택, 비교, 원문 링크, JSON까지 이어진다", async ({ page }) => {
  await mockDart(page);
  await openDart(page);
  await searchFor(page, "노드메이슨");
  await page.getByRole("button", { name: /사업보고서 \(2024\.12\)/ }).click();
  const row = page.locator('[data-item="operatingIncome"]');
  await expect(row).toContainText("적자전환");
  await expect(row.getByRole("link").first()).toHaveAttribute("href", `https://dart.fss.or.kr/dsaf001/main.do?rcpNo=${ids.original}`);
  await expect(page.getByText("가상 문서")).toHaveCount(0);

  await page.getByRole("button", { name: "영업이익 얼마나 바뀌었어?" }).click();
  await expect(page.getByTestId("answer")).toContainText("적자전환");
  await page.getByRole("button", { name: "에이전트용 JSON" }).click();
  const json = JSON.parse(await page.getByTestId("agent-json").innerText());
  expect(json).toMatchObject({ isSampleData: false, comparable: true, delta: { operatingIncome: { amount: "-219059222" } } });
});

test("실제 공시: 기준이 다르면 똑같이 계산을 보류한다", async ({ page }) => {
  await mockDart(page, "separate");
  await openDart(page);
  await searchFor(page, "노드메이슨");
  await page.getByRole("button", { name: /사업보고서 \(2024\.12\)/ }).click();
  await expect(page.getByTestId("hold-notice")).toContainText("원공시는 별도 기준, 정정본은 연결 기준");
  await expect(page.locator('[data-item="revenue"] td').last()).toHaveText("계산 보류");
});

test("키가 없으면 이유를 알리고 샘플은 그대로 동작한다", async ({ page }) => {
  test.skip(Boolean(process.env.E2E_BASE_URL), "배포 환경에는 키가 있을 수 있다");
  await openDart(page);
  await searchFor(page, "노드메이슨");
  await expect(page.getByRole("alert").filter({ hasText: "인증키" })).toBeVisible();
  await page.getByRole("button", { name: "가상 샘플로 보기" }).click();
  await expect(page.locator('[data-item="operatingIncome"]')).toContainText("−26억원");
});

test("실제 공시 화면이 조 단위 금액에서도 가로로 넘치지 않는다", async ({ page }) => {
  await mockDart(page, "consolidated", "(316,587,850,779,912)");
  await openDart(page);
  await searchFor(page, "노드메이슨");
  await page.getByRole("button", { name: /사업보고서 \(2024\.12\)/ }).click();
  await expect(page.getByTestId("diff-table")).toBeVisible();
  const overflow = await page.evaluate(() => {
    const t = document.querySelector('[data-testid="diff-table"]')!.parentElement!;
    return Math.max(document.documentElement.scrollWidth - document.documentElement.clientWidth, t.scrollWidth - t.clientWidth);
  });
  expect(overflow).toBeLessThanOrEqual(0);
});
