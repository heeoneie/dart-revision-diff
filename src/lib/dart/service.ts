import type { Filing, RevisionPair, Scope } from "../types";
import { DartError, decodeDocument, getJson, getZip } from "./client";
import { findCompanies, parseCorpCodes, type Company } from "./corpCodes";
import { parseReport, type ParsedReport, type Statement } from "./document";
import { matchRevisionPairs, type FilingRef, type FilingRow, type RevisionPairRef } from "./pairs";

export interface SearchResult {
  /** 하나로 정해졌을 때만 있다 */
  company: Company | null;
  companies: Company[];
  pairs: RevisionPairRef[];
}

const DAY = 86_400_000;
const cache = new Map<string, { value: Promise<unknown>; expires: number }>();

/** 같은 서버 인스턴스 안에서 결과를 다시 쓴다. 실패한 요청은 남기지 않는다. */
function cached<T>(key: string, ttl: number, load: () => Promise<T>): Promise<T> {
  const hit = cache.get(key);
  if (hit && hit.expires > Date.now()) return hit.value as Promise<T>;
  const value = load();
  cache.delete(key);
  cache.set(key, { value, expires: Date.now() + ttl });
  value.catch(() => {
    if (cache.get(key)?.value === value) cache.delete(key);
  });
  const oldest = [...cache.keys()].find((k) => k !== "corpCodes");
  if (cache.size > 100 && oldest) cache.delete(oldest);
  return value;
}

const loadCompanies = () =>
  cached("corpCodes", DAY, async () => {
    const [xml] = Object.values(await getZip("corpCode.xml", {}));
    if (!xml) throw new DartError("UPSTREAM_ERROR", "OpenDART 회사 목록이 비어 있습니다.");
    return parseCorpCodes(decodeDocument(xml));
  });

const ymd = (d: Date) => d.toISOString().slice(0, 10).replaceAll("-", "");

/** 최근 2년에 제출된 정정본을 찾는다. 원공시는 더 오래됐을 수 있어 목록은 5년치를 받는다. */
const loadPairs = (corpCode: string) =>
  cached(`list:${corpCode}`, 10 * 60_000, async () => {
    const now = new Date();
    const yearsAgo = (n: number) => ymd(new Date(now.getTime() - n * 365 * DAY));
    const rows: FilingRow[] = [];
    try {
      for (let page = 1, total = 1; page <= Math.min(total, 5); page++) {
        const res = await getJson<{ total_page: number; list: FilingRow[] }>("list.json", {
          corp_code: corpCode, bgn_de: yearsAgo(5), end_de: ymd(now), pblntf_ty: "A",
          page_no: String(page), page_count: "100",
        });
        rows.push(...res.list);
        total = Number(res.total_page);
      }
    } catch (e) {
      if (!(e instanceof DartError && e.code === "NOT_FOUND")) throw e;
    }
    return matchRevisionPairs(rows, yearsAgo(2));
  });

export async function search(query: { q?: string; corpCode?: string }): Promise<SearchResult> {
  const all = await loadCompanies();
  const companies = query.corpCode
    ? all.filter((c) => c.corpCode === query.corpCode)
    : findCompanies(all, query.q ?? "");
  if (companies.length === 0)
    throw new DartError("NOT_FOUND", "상장사 목록에서 찾지 못했습니다. 회사명이나 종목코드를 확인해 주세요.");
  const company = companies.length === 1 ? companies[0]! : null;
  return { company, companies, pairs: company ? await loadPairs(company.corpCode) : [] };
}

const loadReport = (receiptNo: string, corpCode: string) =>
  cached(`doc:${receiptNo}`, DAY, async () => {
    const files = await getZip("document.xml", { rcept_no: receiptNo });
    // 감사보고서가 함께 들어 있을 수 있어 접수번호와 이름이 같은 본문만 쓴다.
    const main = files[`${receiptNo}.xml`];
    if (!main) throw new DartError("UNREADABLE_DOCUMENT", `접수번호 ${receiptNo}의 보고서 본문을 찾지 못했습니다.`);
    return parseReport(decodeDocument(main));
  }).then((report) => {
    if (report.corpCode !== null && report.corpCode !== corpCode)
      throw new DartError("DOCUMENT_MISMATCH", `접수번호 ${receiptNo}의 원문이 요청한 회사의 공시가 아닙니다.`);
    return report;
  });

/** 요청한 기준, 없으면 양쪽에 모두 있는 기준(연결 우선), 그것도 없으면 있는 것을 쓴다. */
function pickStatement(report: ParsedReport, other: ParsedReport, requested: Scope | null): Statement | undefined {
  const has = (r: ParsedReport, s: Scope) => r.statements.find((x) => x.basis.scope === s);
  const order: Scope[] = ["consolidated", "separate"];
  const scope = requested ?? order.find((s) => has(report, s) && has(other, s));
  return (scope && has(report, scope)) ?? report.statements[0];
}

export async function loadComparison(
  corpCode: string, originalNo: string, revisedNo: string, scope: Scope | null,
): Promise<RevisionPair> {
  const { company, pairs } = await search({ corpCode });
  const ref = pairs.find((p) => p.original.receiptNo === originalNo && p.revised.receiptNo === revisedNo);
  if (!company || !ref) throw new DartError("NOT_FOUND", "이 회사의 최근 2년 정정 목록에 없는 공시 쌍입니다.");

  const [a, b] = await Promise.all([loadReport(originalNo, corpCode), loadReport(revisedNo, corpCode)]);
  const original = pickStatement(a, b, scope);
  const revised = pickStatement(b, a, scope);
  if (!original || !revised)
    throw new DartError(
      "UNREADABLE_DOCUMENT",
      `${original ? "정정본" : "원공시"}에서 손익계산서를 읽지 못했습니다. 원문을 직접 확인해 주세요.`,
    );

  // 한쪽에서만 읽은 항목을 넘기면 "새로 기재됨"으로 잘못 보인다. 빼고 알린다.
  const inBoth = (id: string) => [original, revised].every((s) => s.items.some((i) => i.id === id));
  const warnings = Object.entries({ revenue: "매출액", operatingIncome: "영업이익", netIncome: "당기순이익" })
    .filter(([id]) => !inBoth(id))
    .map(([, label]) => `${label}은 두 원문 모두에서 확실하게 읽지 못해 비교에서 뺐습니다.`);
  if (warnings.length === 3)
    throw new DartError("UNREADABLE_DOCUMENT", "두 원문에서 함께 읽은 항목이 없습니다. 원문을 직접 확인해 주세요.");
  if (ref.original.isRevision) warnings.push("정정이 여러 번 있어, 최초 공시가 아니라 바로 앞 정정본과 비교했습니다.");

  const toFiling = (r: FilingRef, s: Statement): Filing => ({
    receiptNo: r.receiptNo, title: r.title, filedAt: r.filedAt,
    url: `https://dart.fss.or.kr/dsaf001/main.do?rcpNo=${r.receiptNo}`,
    basis: s.basis, unit: s.unit, excerptHeader: s.excerptHeader,
    items: s.items.filter((i) => inBoth(i.id)),
  });
  return {
    id: ref.id, source: "opendart", caseLabel: null, company: company.name, topic: ref.reportName,
    statedReason: b.correctionReasons.slice(0, 3).join(" / ") || "정정신고에서 사유를 읽지 못했습니다.",
    warnings,
    original: toFiling(ref.original, original),
    revised: toFiling(ref.revised, revised),
  };
}
