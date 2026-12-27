import { expect, test } from "@playwright/test";

test.beforeEach(async ({ page }) => {
  await page.goto("/");
});

const pick = (company: string) => new RegExp(`^케이스 [A-D] ${company}`);

test("정상 비교: 키 없이 열리고 차액을 보여준다", async ({ page }) => {
  const row = page.locator('[data-item="operatingIncome"]');
  await expect(row).toContainText("−26억원");
  await expect(row).toContainText("−20.97%");
  await expect(page.locator('[data-item="revenue"]')).toContainText("변동 없음");
  await expect(page.getByTestId("hold-notice")).toHaveCount(0);
});

test("단위 정규화: 백만원과 억원을 맞춰 비교한다", async ({ page }) => {
  await page.getByRole("button", { name: pick("한빛식품") }).click();
  await expect(page.getByTestId("unit-note")).toContainText("백만원에서 억원");
  await expect(page.locator('[data-item="revenue"]')).toContainText("표시 단위 차이 이내");
  await expect(page.locator('[data-item="operatingIncome"]')).toContainText("−24.76억원");
});

for (const [company, left, right] of [["도담바이오", "별도", "연결"], ["누리물류", "분기(3개월)", "누적(9개월)"]] as const) {
  test(`비교 보류: ${company}는 사유를 표보다 먼저 보여주고 차액이 없다`, async ({ page }) => {
    await page.getByRole("button", { name: pick(company) }).click();
    const notice = page.getByTestId("hold-notice");
    const table = page.getByTestId("diff-table");
    await expect(notice).toContainText(`원공시는 ${left} 기준, 정정본은 ${right} 기준이므로 차액 계산을 보류했습니다.`);
    for (const id of ["revenue", "operatingIncome", "netIncome"])
      await expect(page.locator(`[data-item="${id}"] td`).last()).toHaveText("계산 보류");
    expect((await notice.boundingBox())!.y).toBeLessThan((await table.boundingBox())!.y);
  });
}

test("자연어 질의: 답하고, 샘플을 바꾸면 이전 답이 남지 않는다", async ({ page }) => {
  await page.getByLabel("공시에 대해 질문하기").fill("당기순이익 얼마나 바뀌었어?");
  await page.getByRole("button", { name: "질문", exact: true }).click();
  await expect(page.getByTestId("answer")).toContainText("−20.28억원");
  await page.getByRole("button", { name: pick("도담바이오") }).click();
  await expect(page.getByTestId("answer")).toHaveCount(0);
  await page.getByRole("button", { name: "영업이익 얼마나 바뀌었어?" }).click();
  await expect(page.getByTestId("answer")).toHaveText(/^원공시는 별도 기준/);
});

test("JSON 토글: 질의 결과를 담은 유효한 JSON이고 API와 같다", async ({ page, request }) => {
  await page.getByRole("button", { name: pick("누리물류") }).click();
  await page.getByRole("button", { name: "에이전트용 JSON" }).click();
  const read = async () => JSON.parse(await page.getByTestId("agent-json").innerText());
  expect(await read()).toEqual(await (await request.get("/api/compare?sample=period")).json());

  const question = "영업이익 얼마나 바뀌었어?";
  await page.getByRole("button", { name: question }).click();
  await expect(page.getByTestId("agent-json")).toContainText('"query"');
  const shown = await read();
  expect(shown).toMatchObject({ comparable: false, delta: null, query: { question: "영업이익 얼마나 바뀌었어?" } });
  expect(shown).toEqual(await (await request.post("/api/query", { data: { sample: "period", question } })).json());

  await page.getByRole("button", { name: "읽기 화면" }).click();
  await expect(page.getByTestId("hold-notice")).toBeVisible();
});

test("원문 발췌를 나란히 보여주고 바뀐 금액만 강조한다", async ({ page }) => {
  const original = page.getByTestId("excerpt-original");
  const revised = page.getByTestId("excerpt-revised");
  await expect(original).toContainText("연결 손익계산서");
  await expect(original.locator("mark")).toHaveText(["12,400", "9,310"]);
  await expect(revised.locator("mark")).toHaveText(["9,800", "7,282"]);
});

test("질문에 적힌 회사로 바로 이동한다", async ({ page }) => {
  await page.getByLabel("공시에 대해 질문하기").fill("C기업 정정 공시에서 영업이익이 얼마나 바뀌었나?");
  await page.getByRole("button", { name: "질문", exact: true }).click();
  await expect(page.getByRole("heading", { level: 2 })).toContainText("도담바이오");
  await expect(page.getByTestId("answer")).toHaveText(/^원공시는 별도 기준/);
});

test("화면이 가로로 넘치지 않는다", async ({ page }) => {
  for (const company of ["가온전자", "한빛식품", "도담바이오", "누리물류"]) {
    await page.getByRole("button", { name: pick(company) }).click();
    const overflow = await page.evaluate(() => {
      const table = document.querySelector('[data-testid="diff-table"]')!.parentElement!;
      const root = document.documentElement;
      return Math.max(root.scrollWidth - root.clientWidth, table.scrollWidth - table.clientWidth);
    });
    expect(overflow, company).toBeLessThanOrEqual(0);
  }
});
