export interface Company {
  corpCode: string;
  name: string;
  stockCode: string;
}

/** corpCode.xml에서 상장사(종목코드가 있는 회사)만 뽑는다. */
export function parseCorpCodes(xml: string): Company[] {
  const companies: Company[] = [];
  for (const [, body] of xml.matchAll(/<list>([\s\S]*?)<\/list>/g)) {
    const field = (name: string) => new RegExp(`<${name}>([^<]*)</${name}>`).exec(body!)?.[1]?.trim() ?? "";
    const stockCode = field("stock_code");
    if (stockCode)
      companies.push({
        corpCode: field("corp_code"),
        name: field("corp_name").replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&amp;/g, "&"),
        stockCode,
      });
  }
  return companies;
}

const normalize = (s: string) => s.replace(/\s|\(주\)|㈜|주식회사/g, "").toLowerCase();

/** 이름이나 종목코드가 정확히 같으면 그 회사만, 아니면 이름에 검색어가 든 회사를 최대 10곳 돌려준다. */
export function findCompanies(companies: Company[], query: string): Company[] {
  const q = normalize(query);
  if (!q) return [];
  const exact = companies.filter((c) => normalize(c.name) === q || c.stockCode.toLowerCase() === q);
  if (exact.length > 0) return exact;
  const rank = (c: Company) => (normalize(c.name).startsWith(q) ? 0 : 1000) + c.name.length;
  return companies.filter((c) => normalize(c.name).includes(q)).sort((a, b) => rank(a) - rank(b)).slice(0, 10);
}
