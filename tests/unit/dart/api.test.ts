import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { corpXml, listRow, NODEMASON, originalXml, report, revisedXml, zip } from "./fixtures";

const KEY = "k".repeat(40);
const { corpCode, original, revised } = NODEMASON;
let calls: string[] = [];
let overrides: Record<string, () => Response | Promise<Response>> = {};

beforeEach(() => {
  vi.resetModules(); // 모듈 메모리 캐시를 테스트마다 비운다
  vi.stubEnv("OPENDART_API_KEY", KEY);
  calls = [];
  overrides = {};
  const docs: Record<string, string> = { [original]: originalXml, [revised]: revisedXml };
  vi.stubGlobal("fetch", async (input: string | URL) => {
    const url = new URL(input);
    const name = url.pathname.split("/").pop()!;
    calls.push(name);
    if (overrides[name]) return overrides[name]();
    if (name === "corpCode.xml") return new Response(zip("CORPCODE.xml", corpXml) as BodyInit);
    if (name === "list.json")
      return Response.json({ status: "000", message: "정상", total_page: 1, list: [
        listRow("[기재정정]사업보고서 (2024.12)", revised), listRow("사업보고서 (2024.12)", original),
      ] });
    if (name === "document.xml") {
      const no = url.searchParams.get("rcept_no")!;
      return new Response(zip(`${no}.xml`, docs[no]!) as BodyInit);
    }
    throw new Error(`예상하지 못한 호출: ${name}`);
  });
  vi.setSystemTime(new Date("2026-12-28T00:00:00Z"));
});
afterEach(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
  vi.useRealTimers();
});

const search = async (qs: string) => {
  const { GET } = await import("@/app/api/dart/search/route");
  return GET(new Request(`http://test/api/dart/search?${qs}`));
};
const compare = async (qs = "") => {
  const { GET } = await import("@/app/api/dart/compare/route");
  return GET(new Request(`http://test/api/dart/compare?corpCode=${corpCode}&original=${original}&revised=${revised}${qs}`));
};

describe("GET /api/dart/search", () => {
  it("회사명으로 정정 공시 쌍을 찾는다", async () => {
    const res = await search("q=노드메이슨");
    expect(res.status).toBe(200);
    expect(await res.json()).toMatchObject({ company: { corpCode, name: "노드메이슨" }, pairs: [{ id: `${original}-${revised}` }] });
  });

  it("후보가 여럿이면 고르게 한다", async () => {
    const body = await (await search("q=삼성")).json();
    expect(body.company).toBeNull();
    expect(body.companies).toHaveLength(2);
    expect(calls).toEqual(["corpCode.xml"]);
  });

  it("고유번호 목록은 한 번만 받는다", async () => {
    await Promise.all([search("q=노드메이슨"), search("q=삼성전자")]);
    await search("q=삼성");
    expect(calls.filter((c) => c === "corpCode.xml")).toHaveLength(1);
  });

  it("목록을 받다 실패하면 다음 요청에서 다시 받는다", async () => {
    overrides["corpCode.xml"] = () => Promise.reject(new TypeError("fetch failed"));
    expect((await search("q=노드메이슨")).status).toBe(502);
    overrides = {};
    expect((await search("q=노드메이슨")).status).toBe(200);
  });

  it("없는 회사는 404, 빈 검색어는 400", async () => {
    expect((await search("q=없는회사")).status).toBe(404);
    expect((await search("q=")).status).toBe(400);
  });

  it("공시가 없다는 응답(013)은 오류가 아니라 빈 목록이다", async () => {
    overrides["list.json"] = () => Response.json({ status: "013", message: "조회된 데이타가 없습니다." });
    expect(await (await search("q=노드메이슨")).json()).toMatchObject({ pairs: [] });
  });
});

describe("GET /api/dart/compare", () => {
  it("실제 정정: 연결 영업이익이 흑자에서 적자로 바뀐 것을 원문에서 읽는다", async () => {
    const body = await (await compare()).json();
    expect(body).toMatchObject({ isSampleData: false, comparable: true, company: "노드메이슨", statedReason: "정정기재" });
    expect(body.delta.operatingIncome).toMatchObject({ kind: "changed", amount: "-219059222", changePct: null, signFlip: "적자전환" });
    expect(body.citations.every((c: { url: string }) => c.url.startsWith("https://dart.fss.or.kr/dsaf001/main.do?rcpNo="))).toBe(true);
    expect(calls).not.toContain("fnlttSinglAcntAll.json");
  });

  it("별도 기준을 고를 수 있다", async () => {
    const body = await (await compare("&scope=separate")).json();
    expect(body.delta.revenue.kind).toBe("unchanged");
    expect(body.delta.operatingIncome.amount).toBe("-50144949");
  });

  it("두 공시에 공통 기준이 없으면 계산을 보류한다", async () => {
    const blocks = /<TABLE-GROUP[\s\S]*?<\/TABLE-GROUP>/g;
    const sep = originalXml.match(blocks)![1]!;
    const con = revisedXml.match(blocks)!.find((b) => b.includes("(190,143,795)"))!;
    overrides["document.xml"] = (() => {
      let n = 0;
      return () => (n++ === 0
        ? new Response(zip(`${original}.xml`, report(sep)) as BodyInit)
        : new Response(zip(`${revised}.xml`, report(con)) as BodyInit));
    })();
    const body = await (await compare()).json();
    expect(body).toMatchObject({ comparable: false, delta: null, holdReasons: [{ code: "SCOPE_MISMATCH" }] });
  });

  it("단위를 읽지 못하면 계산을 보류한다", async () => {
    let n = 0;
    overrides["document.xml"] = () => (n++ === 0
      ? new Response(zip(`${original}.xml`, originalXml.replaceAll("(단위 : 원)", "")) as BodyInit)
      : new Response(zip(`${revised}.xml`, revisedXml) as BodyInit));
    const body = await (await compare()).json();
    expect(body).toMatchObject({ comparable: false, delta: null });
    expect(body.holdReasons.map((r: { code: string }) => r.code)).toContain("UNIT_UNKNOWN");
  });

  it("한쪽에서만 읽은 항목은 새로 기재됐다고 하지 않고 경고로 남긴다", async () => {
    let n = 0;
    overrides["document.xml"] = () => (n++ === 0
      ? new Response(zip(`${original}.xml`, originalXml.replace("28,915,427", "-")) as BodyInit)
      : new Response(zip(`${revised}.xml`, revisedXml) as BodyInit));
    const body = await (await compare()).json();
    expect(Object.keys(body.delta)).toEqual(["revenue", "netIncome"]);
    expect(body.warnings.join()).toContain("영업이익");
  });

  it("euc-kr 원문도 읽는다", async () => {
    // "연결"을 뺀 ASCII 문서로는 확인할 수 없으므로, 디코더에 직접 cp949 바이트를 준다.
    const { decodeDocument } = await import("@/lib/dart/client");
    expect(decodeDocument(new Uint8Array([0xbf, 0xac, 0xb0, 0xe1]))).toBe("연결");
  });

  it("다른 회사의 원문이 오면 비교하지 않는다", async () => {
    overrides["document.xml"] = () => new Response(zip(`${original}.xml`, report("", "00126380")) as BodyInit);
    const res = await compare();
    expect(res.status).toBe(502);
    expect((await res.json()).error).toBe("DOCUMENT_MISMATCH");
  });

  it("손익계산서를 찾지 못하면 빈 비교 대신 오류를 낸다", async () => {
    overrides["document.xml"] = () => new Response(zip(`${original}.xml`, report("")) as BodyInit);
    expect((await compare()).status).toBe(422);
  });

  it("목록에 없는 쌍과 잘못된 번호는 거부한다", async () => {
    const { GET } = await import("@/app/api/dart/compare/route");
    const get = (a: string, b: string) => GET(new Request(`http://test/?corpCode=${corpCode}&original=${a}&revised=${b}`));
    expect((await get(revised, original)).status).toBe(404);
    expect((await get("1", revised)).status).toBe(400);
  });
});

describe("키와 장애 처리", () => {
  it("키가 없으면 외부 호출 없이 503을 준다. 샘플 API는 그대로 동작한다", async () => {
    vi.stubEnv("OPENDART_API_KEY", "");
    for (const res of [await search("q=노드메이슨"), await compare()]) {
      expect(res.status).toBe(503);
      expect((await res.json()).error).toBe("NO_API_KEY");
    }
    expect(calls).toEqual([]);
    const { GET } = await import("@/app/api/compare/route");
    expect(GET(new Request("http://test/api/compare?sample=normal")).status).toBe(200);
  });

  it("한도 초과(020)를 구분하고, 어떤 오류에도 키를 내보내지 않는다", async () => {
    overrides["list.json"] = () => Response.json({ status: "020", message: "요청 제한을 초과하였습니다." });
    const limited = await search("q=노드메이슨");
    expect(limited.status).toBe(429);
    overrides["list.json"] = () => Promise.reject(new Error(`failed: https://opendart.fss.or.kr/api/list.json?crtfc_key=${KEY}`));
    const failed = await search("q=노드메이슨");
    expect(failed.status).toBe(502);
    overrides["document.xml"] = () => new Response("<result><status>010</status><message>등록되지 않은 키입니다.</message></result>");
    overrides["list.json"] = undefined as never;
    const invalid = await compare();
    expect(invalid.status).toBe(502);
    for (const r of [limited, failed, invalid]) {
      expect(r.headers.get("cache-control")).toBe("no-store");
      expect(await r.text()).not.toContain(KEY);
    }
  });
});
