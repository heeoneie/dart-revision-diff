/** list.json의 공시 한 건 가운데 쓰는 필드 */
export interface FilingRow {
  report_nm: string;
  rcept_no: string;
  rcept_dt: string;
}

export interface FilingRef {
  receiptNo: string;
  title: string;
  /** 접수일. OpenDART는 접수 시각을 주지 않는다. */
  filedAt: string;
  isRevision: boolean;
}

export interface RevisionPairRef {
  id: string;
  reportName: string;
  original: FilingRef;
  revised: FilingRef;
}

const nameOf = (title: string) => title.replace(/\[[^\]]*\]/g, "").replace(/\s+/g, " ").trim();

const toRef = (r: FilingRow): FilingRef => ({
  receiptNo: r.rcept_no,
  title: r.report_nm.trim(),
  filedAt: `${r.rcept_dt.slice(0, 4)}-${r.rcept_dt.slice(4, 6)}-${r.rcept_dt.slice(6, 8)}`,
  isRevision: r.report_nm.includes("[기재정정]"),
});

/**
 * [기재정정] 보고서를 같은 보고서의 바로 앞 제출본과 묶는다.
 * 정정이 거듭되면 앞선 정정본이 비교 대상이 된다. 첨부만 바뀐 제출본은 건너뛰되,
 * 앞선 제출본이 없으면 원공시에 [첨부추가] 표시가 붙은 것이므로 원공시로 쓴다.
 */
export function matchRevisionPairs(rows: FilingRow[], since: string): RevisionPairRef[] {
  const reports = rows
    .filter((r) => /^(사업|반기|분기)보고서/.test(nameOf(r.report_nm)))
    .sort((a, b) => a.rcept_no.localeCompare(b.rcept_no));
  const previous = new Map<string, FilingRow>();
  const pairs: RevisionPairRef[] = [];
  for (const r of reports) {
    const reportName = nameOf(r.report_nm);
    const before = previous.get(reportName);
    if (before && /\[첨부/.test(r.report_nm) && !r.report_nm.includes("[기재정정]")) continue;
    if (before && r.report_nm.includes("[기재정정]") && r.rcept_dt >= since)
      pairs.push({ id: `${before.rcept_no}-${r.rcept_no}`, reportName, original: toRef(before), revised: toRef(r) });
    previous.set(reportName, r);
  }
  return pairs.reverse();
}
