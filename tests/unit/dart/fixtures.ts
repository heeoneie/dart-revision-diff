import { strToU8, zipSync } from "fflate";

/**
 * 표의 배치와 금액은 DART 공개 뷰어에서 확인한 노드메이슨 사업보고서(2024.12)에서 필요한 줄만 옮긴 것이다.
 * 원공시 20250318001317, 정정본 20250828000839. 태그는 document.xml 형식에 맞춰 다시 적었다.
 */
export const NODEMASON = { corpCode: "00999999", original: "20250318001317", revised: "20250828000839" };

type Row = [label: string, ...cells: string[]];

export const statement = (o: {
  toc: string; title: string; periods: string[]; unit: string; head: string; rows: Row[];
}) => `
<TABLE-GROUP ACLASS="XBRL"><TITLE ATOC="Y">${o.toc}</TITLE>
<TABLE BORDER="0"><TBODY>
<TR><TD><P USERMARK="B">${o.title}</P></TD></TR>
${o.periods.map((p) => `<TR><TD><P>${p}</P></TD></TR>`).join("\n")}
<TR><TD><P>(단위 : ${o.unit})</P></TD></TR></TBODY></TABLE>
<TABLE BORDER="1"><THEAD>${o.head}</THEAD><TBODY>
${o.rows.map(([l, ...c]) => `<TR><TD><P>${l}</P></TD>${c.map((x) => `<TE ALIGN="RIGHT"><P>${x}</P></TE>`).join("")}</TR>`).join("\n")}
</TBODY></TABLE></TABLE-GROUP>`;

export const annualHead = "<TR><TH>　</TH><TH><P>제 12 기</P></TH><TH><P>제 11 기</P></TH></TR>";
export const annualPeriods = ["제 12 기 2024.01.01 부터 2024.12.31 까지", "제 11 기 2023.01.01 부터 2023.12.31 까지"];

export const report = (body: string, corpCode = NODEMASON.corpCode) => `<?xml version="1.0" encoding="utf-8"?>
<DOCUMENT><DOCUMENT-NAME ACODE="11011">사업보고서</DOCUMENT-NAME>
<COMPANY-NAME AREGCIK="${corpCode}">노드메이슨</COMPANY-NAME><BODY>
<P>R&D 비용과 <기후변화> 대응</P>${body}</BODY></DOCUMENT>`;

const consolidated = (rows: Row[]) =>
  statement({ toc: "2-2. 연결 포괄손익계산서", title: "연결 포괄손익계산서", periods: annualPeriods, unit: "원", head: annualHead, rows });
const separate = (rows: Row[]) =>
  statement({ toc: "4-2. 포괄손익계산서", title: "포괄손익계산서", periods: annualPeriods, unit: "원", head: annualHead, rows });

export const originalXml = report(
  consolidated([
    ["매출액", "21,650,735,678", "19,488,557,236"],
    ["영업이익(손실)", "28,915,427", "(3,588,338,302)"],
    ["당기순이익(손실)", "(1,141,808,964)", "(4,915,965,593)"],
    ["당기순이익(손실)의 귀속", "　", "　"],
  ]) +
    separate([
      ["매출액", "17,539,211,013", "17,169,234,611"],
      ["영업이익(손실)", "269,384,251", "(1,453,356,053)"],
      ["당기순이익(손실)", "(990,491,039)", "(3,563,994,661)"],
    ]),
);

export const revisedXml = report(
  `<LIBRARY><CORRECTION><TITLE ATOC="Y">정 정 신 고 (보고)</TITLE>
<TABLE BORDER="1"><THEAD><TR><TH>항 &nbsp;목</TH><TH>정정요구ㆍ명령<BR/>관련 여부</TH><TH>정정사유</TH><TH>정 정 전</TH><TH>정 정 후</TH></TR></THEAD><TBODY>
<TR><TD>Ⅲ. 재무에 관한 사항<BR/>2. 연결재무제표</TD><TD>예</TD><TD>정정기재</TD><TD COLSPAN="2" ROWSPAN="2">본문 내용을 참고하시기 바랍니다.</TD></TR>
<TR><TD>Ⅲ. 재무에 관한 사항<BR/>4. 재무제표</TD><TD>예</TD><TD>정정기재</TD></TR></TBODY></TABLE>
${statement({
  toc: "주1) 정정 전", title: "연결 포괄손익계산서", periods: annualPeriods, unit: "백만원", head: annualHead,
  rows: [["매출액", "1", "1"], ["영업이익", "1", "1"], ["당기순이익", "1", "1"]],
}).replace(/<\/?TITLE[^>]*>/g, "")}</CORRECTION></LIBRARY>` +
    consolidated([
      ["매출액", "21,482,889,038", "19,488,557,236"],
      ["영업이익(손실)", "(190,143,795)", "(3,588,338,302)"],
      ["당기순이익(손실)", "(1,309,655,604)", "(4,915,965,593)"],
    ]) +
    separate([
      ["매출액", "17,539,211,013", "17,169,234,611"],
      ["영업이익(손실)", "219,239,302", "(1,453,356,053)"],
      ["당기순이익(손실)", "(990,491,039)", "(3,563,994,661)"],
    ]),
);

export const zip = (name: string, text: string | Uint8Array) =>
  zipSync({ [name]: typeof text === "string" ? strToU8(text) : text });

export const corpXml = `<?xml version="1.0" encoding="UTF-8"?><result>
<list><corp_code>${NODEMASON.corpCode}</corp_code><corp_name>노드메이슨</corp_name><stock_code>999990</stock_code><modify_date>20250101</modify_date></list>
<list><corp_code>00126380</corp_code><corp_name>삼성전자</corp_name><corp_eng_name>SAMSUNG</corp_eng_name><stock_code>005930</stock_code><modify_date>20250101</modify_date></list>
<list><corp_code>00000001</corp_code><corp_name>삼성전자판매</corp_name><stock_code> </stock_code><modify_date>20250101</modify_date></list>
<list><corp_code>00000002</corp_code><corp_name>삼성&amp;파트너스</corp_name><stock_code>000001</stock_code><modify_date>20250101</modify_date></list>
</result>`;

export const listRow = (report_nm: string, rcept_no: string) => ({
  corp_code: NODEMASON.corpCode, corp_name: "노드메이슨", stock_code: "999990", corp_cls: "K",
  report_nm, rcept_no, flr_nm: "노드메이슨", rcept_dt: rcept_no.slice(0, 8), rm: "",
});
