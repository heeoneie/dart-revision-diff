import { unzipSync } from "fflate";

export type DartErrorCode =
  | "NO_API_KEY" | "INVALID_REQUEST" | "NOT_FOUND" | "RATE_LIMITED"
  | "UPSTREAM_ERROR" | "DOCUMENT_MISMATCH" | "UNREADABLE_DOCUMENT";

const HTTP_STATUS: Record<DartErrorCode, number> = {
  NO_API_KEY: 503, INVALID_REQUEST: 400, NOT_FOUND: 404, RATE_LIMITED: 429,
  UPSTREAM_ERROR: 502, DOCUMENT_MISMATCH: 502, UNREADABLE_DOCUMENT: 422,
};

export class DartError extends Error {
  constructor(readonly code: DartErrorCode, message: string) {
    super(message);
  }
}

/** 오류 응답. 원래 오류 문구에는 키가 든 주소가 섞일 수 있어 내보내지 않는다. */
export function errorResponse(e: unknown): Response {
  const err = e instanceof DartError ? e : new DartError("UPSTREAM_ERROR", "공시를 처리하지 못했습니다.");
  if (!(e instanceof DartError)) console.error("DART 처리 오류", e instanceof Error ? e.name : typeof e);
  return Response.json(
    { error: err.code, message: err.message },
    { status: HTTP_STATUS[err.code], headers: { "Cache-Control": "no-store" } },
  );
}

async function request(path: string, params: Record<string, string>): Promise<Response> {
  const key = process.env.OPENDART_API_KEY?.trim();
  if (!key) throw new DartError("NO_API_KEY", "서버에 OpenDART 인증키가 설정되지 않아 실제 공시를 조회할 수 없습니다.");
  const url = new URL(`https://opendart.fss.or.kr/api/${path}`);
  url.search = new URLSearchParams({ crtfc_key: key, ...params }).toString();
  let res: Response;
  try {
    res = await fetch(url, { signal: AbortSignal.timeout(25_000), cache: "no-store" });
  } catch {
    throw new DartError("UPSTREAM_ERROR", "OpenDART에 연결하지 못했습니다. 잠시 뒤 다시 시도해 주세요.");
  }
  if (!res.ok) throw new DartError("UPSTREAM_ERROR", `OpenDART가 오류로 응답했습니다 (HTTP ${res.status}).`);
  return res;
}

function throwForStatus(status: string): never {
  if (status === "020") throw new DartError("RATE_LIMITED", "OpenDART 요청 한도를 넘었습니다. 잠시 뒤 다시 시도해 주세요.");
  if (status === "013" || status === "014") throw new DartError("NOT_FOUND", "OpenDART에 해당 자료가 없습니다.");
  if (["010", "011", "012", "901"].includes(status))
    throw new DartError("UPSTREAM_ERROR", `서버의 OpenDART 인증키를 사용할 수 없습니다 (코드 ${status}).`);
  throw new DartError("UPSTREAM_ERROR", `OpenDART가 요청을 처리하지 못했습니다 (코드 ${status || "없음"}).`);
}

export async function getJson<T>(path: string, params: Record<string, string>): Promise<T> {
  const body = (await (await request(path, params)).json().catch(() => ({}))) as { status?: string };
  if (body.status !== "000") throwForStatus(body.status ?? "");
  return body as T;
}

export async function getZip(path: string, params: Record<string, string>): Promise<Record<string, Uint8Array>> {
  const bytes = new Uint8Array(await (await request(path, params)).arrayBuffer());
  // 실패하면 ZIP 대신 XML이나 JSON으로 상태 코드를 준다.
  if (bytes[0] !== 0x50 || bytes[1] !== 0x4b) {
    const text = new TextDecoder().decode(bytes.subarray(0, 2000));
    throwForStatus(/<status>\s*(\d+)|"status"\s*:\s*"(\d+)"/.exec(text)?.slice(1).find(Boolean) ?? "");
  }
  try {
    return unzipSync(bytes);
  } catch {
    throw new DartError("UPSTREAM_ERROR", "OpenDART가 보낸 압축 파일을 열지 못했습니다.");
  }
}

/** 예전 원문은 utf-8로 선언하고 실제로는 cp949인 경우가 있다. */
export function decodeDocument(bytes: Uint8Array): string {
  try {
    return new TextDecoder("utf-8", { fatal: true }).decode(bytes);
  } catch {
    return new TextDecoder("euc-kr").decode(bytes);
  }
}
