import type { Basis, ExcerptHeader, LineItem, Unit } from "../types";

/** 원문에서 읽은 손익계산서 하나 */
export interface Statement {
  basis: Basis;
  unit: Unit | null;
  excerptHeader: ExcerptHeader;
  items: LineItem[];
}

export interface ParsedReport {
  corpCode: string | null;
  statements: Statement[];
  correctionReasons: string[];
}

type Block = { type: "title" | "text"; text: string } | { type: "table"; rows: string[][] };

const NUMBER = /^(?:\([\d,]+(?:\.\d+)?\)|[-△▲]?[\d,]*\d(?:\.\d+)?)$/;
const compact = (s: string) => s.replace(/[\s\u3000]/g, "");

function decodeText(s: string): string {
  return s
    .replace(/&(?:nbsp|cr);/g, " ")
    .replace(/&#(x?)([0-9a-f]+);/gi, (all, hex: string, n: string) => {
      const code = parseInt(n, hex ? 16 : 10);
      return code > 0 && code <= 0x10ffff ? String.fromCodePoint(code) : all;
    })
    .replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&quot;/g, '"').replace(/&amp;/g, "&")
    .replace(/[\s\u3000]+/g, " ")
    .trim();
}

/**
 * 원문을 제목, 문단, 표의 순서로 훑는다. DART 원문은 맨 &나 <한글> 같은 글자가 섞여
 * 엄격한 XML 파서로 읽히지 않으므로, 아는 태그만 해석하고 나머지는 글자로 둔다.
 */
function* readBlocks(xml: string): Generator<Block & { inCorrection: boolean }> {
  interface Table { rows: string[][]; spans: Map<string, string>; row: number; col: number; cell: { text: string; cols: number; rows: number } | null }
  const tables: Table[] = [];
  let text = "";
  let inTitle = false;
  let correction = 0;
  const flush = (type: "title" | "text") => {
    const t = decodeText(text);
    text = "";
    return t ? { type, text: t, inCorrection: correction > 0 } : null;
  };
  const closeCell = (t: Table) => {
    if (!t.cell) return;
    const { text: raw, cols, rows } = t.cell;
    const value = decodeText(raw);
    while (t.spans.has(`${t.row},${t.col}`)) t.rows[t.row]![t.col] = t.spans.get(`${t.row},${t.col++}`)!;
    for (let c = 0; c < cols; c++) {
      t.rows[t.row]![t.col + c] = value;
      for (let r = 1; r < rows; r++) t.spans.set(`${t.row + r},${t.col + c}`, value);
    }
    t.col += cols;
    t.cell = null;
  };
  const closeRow = (t: Table) => {
    closeCell(t);
    if (t.row < 0) return;
    while (t.spans.has(`${t.row},${t.col}`)) t.rows[t.row]![t.col] = t.spans.get(`${t.row},${t.col++}`)!;
  };
  const addText = (s: string) => {
    const cell = tables.at(-1)?.cell;
    if (cell) cell.text += s;
    else if (tables.length === 0) text += s;
  };

  const tag = /<(\/?)([A-Za-z][A-Za-z0-9-]*)((?:\s[^<>]*)?)\/?>/g;
  let last = 0;
  for (let m = tag.exec(xml); m; m = tag.exec(xml)) {
    addText(xml.slice(last, m.index));
    last = tag.lastIndex;
    const closing = m[1] === "/";
    const selfClosing = m[0].endsWith("/>");
    const name = m[2]!.toUpperCase();
    const t = tables.at(-1);
    switch (name) {
      case "CORRECTION":
        correction += closing ? -1 : 1;
        break;
      case "TITLE": {
        const b = flush(closing && inTitle ? "title" : "text");
        inTitle = !closing;
        if (b) yield b;
        break;
      }
      case "TABLE":
        if (!closing) {
          const b = tables.length === 0 ? flush("text") : null;
          if (b) yield b;
          tables.push({ rows: [], spans: new Map(), row: -1, col: 0, cell: null });
        } else if (t) {
          closeRow(t);
          tables.pop();
          yield { type: "table", rows: t.rows.map((r) => Array.from(r, (c) => c ?? "")), inCorrection: correction > 0 };
        }
        break;
      case "TR":
        if (!t) break;
        closeRow(t);
        if (!closing) {
          t.rows.push([]);
          t.row = t.rows.length - 1;
          t.col = 0;
        }
        break;
      case "TD": case "TH": case "TE": case "TU":
        if (!t || t.row < 0) break;
        closeCell(t);
        if (!closing) {
          const span = (a: string) => {
            const n = Number(new RegExp(`\\b${a}\\s*=\\s*["']?(\\d+)`, "i").exec(m![3]!)?.[1] ?? 1);
            return Math.min(Math.max(n, 1), 200);
          };
          t.cell = { text: "", cols: span("COLSPAN"), rows: span("ROWSPAN") };
          if (selfClosing) closeCell(t);
        }
        break;
      case "P": {
        if (tables.length > 0 || inTitle) {
          addText(" ");
          break;
        }
        const b = flush("text");
        if (b) yield b;
        break;
      }
      case "BR":
        addText(" ");
        break;
    }
  }
}

const ITEM_LABELS: { id: string; label: string; pattern: RegExp }[] = [
  { id: "revenue", label: "매출액", pattern: /^(매출액|매출|수익|수익\(매출액\)|영업수익)$/ },
  { id: "operatingIncome", label: "영업이익", pattern: /^영업(이익|손실|손익)$/ },
  { id: "netIncome", label: "당기순이익", pattern: /^(연결)?(당기|반기|분기)(순이익|순손실|순손익|손익)$/ },
];

/** "Ⅴ. 영업이익(손실) (주5,29)" → "영업이익" */
const normalizeLabel = (s: string) =>
  compact(s)
    .replace(/^[\dIVXⅠ-Ⅻ]+[.．]/i, "")
    .replace(/\(주석?[^)]*\)/g, "")
    .replace(/\((손실|이익)\)/g, "");

function readUnit(line: string | undefined): { unit: Unit | null; currency: string | null } {
  const name = /단위\s*[:：]?\s*([^)\s,]+)/.exec(line ?? "")?.[1] ?? "";
  if (name === "원" || name === "천원" || name === "백만원" || name === "억원") return { unit: name, currency: "KRW" };
  return { unit: null, currency: /[A-Z]{3}/.exec(name)?.[0] ?? null };
}

const pad = (n: string | number) => String(n).padStart(2, "0");

/** 표의 금액 열 가운데 당기 열을 고른다. 3개월과 누적이 함께 있으면 누적을 고른다. */
function currentColumns(head: string[][], width: number, periodLine: string | undefined) {
  const text = (c: number) => compact(head.map((r) => r[c] ?? "").join(" "));
  const term = /제\d+기/.exec(compact(periodLine ?? ""))?.[0];
  let cols = Array.from({ length: width - 1 }, (_, i) => i + 1).filter((c) => !text(c).includes("주석"));
  const group = cols.filter((c) => term && text(c).includes(term));
  if (group.length > 0) cols = group;
  const total = cols.find((c) => text(c).includes("누적"));
  if (total !== undefined) return { cols: [total], span: "누적" as const };
  const quarter = cols.find((c) => text(c).includes("3개월"));
  if (quarter !== undefined) return { cols: [quarter], span: "3개월" as const };
  // 기수가 적힌 열이 없으면 첫 열이 당기다. 있으면 그 묶음 안에서 금액이 적힌 열을 쓴다.
  return { cols: group.length > 0 ? cols : cols.slice(0, 1), span: null };
}

function readPeriod(line: string | undefined, span: "누적" | "3개월" | null) {
  const d = String.raw`(\d{4})\s*[.년-]\s*(\d{1,2})\s*[.월-]\s*(\d{1,2})\s*일?`;
  const m = new RegExp(`${d}\\s*(?:부터|~)\\s*${d}`).exec(line ?? "");
  if (!m) return { periodType: null, periodStart: null, periodEnd: null };
  const periodEnd = `${m[4]}-${pad(m[5]!)}-${pad(m[6]!)}`;
  if (span === "3개월") {
    const start = new Date(Date.UTC(Number(m[4]), Number(m[5]) - 3, 1)).toISOString().slice(0, 10);
    return { periodType: "quarter" as const, periodStart: start, periodEnd };
  }
  const months = (Number(m[4]) - Number(m[1])) * 12 + Number(m[5]) - Number(m[2]) + 1;
  return {
    periodType: span === null && months >= 12 ? ("annual" as const) : ("cumulative" as const),
    periodStart: `${m[1]}-${pad(m[2]!)}-${pad(m[3]!)}`,
    periodEnd,
  };
}

function readStatement(rows: string[][], header: string[], section: string): Statement | null {
  const title = header.findLast((l) => /^(연결)?(포괄)?손익계산서$/.test(compact(l)));
  if (!title) return null;
  const isAmountRow = (r: string[]) => r.slice(1).some((c) => NUMBER.test(c.trim()));
  const firstAmount = rows.findIndex(isAmountRow);
  if (firstAmount < 0) return null;

  // 당기가 가장 먼저 적힌다.
  const lines = header.slice(header.lastIndexOf(title) + 1);
  const periodLine = lines.find((l) => /\d{4}.*(부터|~)/.test(l));
  const unitLine = lines.findLast((l) => l.includes("단위"));
  const width = Math.max(...rows.map((r) => r.length));
  const { cols, span } = currentColumns(rows.slice(0, firstAmount), width, periodLine);

  const items: LineItem[] = [];
  for (const { id, label, pattern } of ITEM_LABELS) {
    const row = rows.find((r) => pattern.test(normalizeLabel(r[0] ?? "")) && isAmountRow(r));
    const value = row && cols.map((c) => (row[c] ?? "").trim()).find((v) => NUMBER.test(v));
    if (!row || !value) continue;
    // "영업손실 30"의 30은 손실인지 이익인지 표기만으로 알 수 없다.
    const name = compact(row[0]!);
    if (name.includes("손실") && !/이익|손익/.test(name) && /^\d/.test(value)) continue;
    items.push({ id, label, value, excerpt: `${row[0]}  ${value}` });
  }
  if (items.length === 0) return null;

  const { unit, currency } = readUnit(unitLine);
  const context = compact(section + title);
  const scope = context.includes("연결") ? "consolidated" : /재무제표|손익계산서/.test(compact(section)) ? "separate" : null;
  return {
    basis: { scope, ...readPeriod(periodLine, span), currency },
    unit,
    excerptHeader: {
      section: section || "손익계산서",
      statement: title,
      period: [periodLine ?? "기간 확인 안 됨", span && `${span} 금액`].filter(Boolean).join(", "),
      unit: unitLine ?? "단위 확인 안 됨",
    },
    items,
  };
}

function readCorrectionReasons(rows: string[][]): string[] {
  const head = rows.findIndex((r) => r.some((c) => compact(c) === "정정사유"));
  if (head < 0) return [];
  const col = rows[head]!.findIndex((c) => compact(c) === "정정사유");
  return rows.slice(head + 1).map((r) => r[col] ?? "").filter((c) => compact(c) !== "" && c !== "-");
}

/** 정기보고서 원문(document.xml)에서 손익계산서와 정정사유를 읽는다. */
export function parseReport(xml: string): ParsedReport {
  const statements: Statement[] = [];
  const reasons = new Set<string>();
  let header: string[] = [];
  let section = "";
  for (const b of readBlocks(xml)) {
    if (b.type === "table") {
      if (reasons.size === 0) for (const r of readCorrectionReasons(b.rows)) reasons.add(r);
      // 정정신고에는 정정 전후의 표가 발췌돼 있어 본문의 재무제표와 헷갈린다.
      if (b.inCorrection || /정정신고/.test(compact(section))) continue;
      const cells = b.rows.flatMap((r) => [...new Set(r)]).filter(Boolean);
      const s = readStatement(b.rows, [...header, ...(b.rows.length > 6 ? b.rows.slice(0, 6).flat() : [])], section);
      if (s) {
        // 손익계산서와 포괄손익계산서가 나뉜 경우 매출액과 영업이익이 있는 앞의 표를 쓴다.
        if (!statements.some((x) => x.basis.scope === s.basis.scope)) statements.push(s);
        header = [];
      } else header = [...header, ...cells].slice(-12);
    } else if (b.type === "title") {
      section = b.text;
      header = [];
    } else header = [...header, b.text].slice(-12);
  }
  const corpCode = /<COMPANY-NAME[^>]*\bAREGCIK\s*=\s*["']?(\d{8})/i.exec(xml)?.[1] ?? null;
  return { corpCode, statements, correctionReasons: [...reasons] };
}
