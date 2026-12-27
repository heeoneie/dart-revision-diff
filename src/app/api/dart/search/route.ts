import { DartError, errorResponse } from "@/lib/dart/client";
import { search } from "@/lib/dart/service";

export const maxDuration = 60;

export async function GET(request: Request) {
  try {
    const params = new URL(request.url).searchParams;
    const q = params.get("q")?.trim() ?? "";
    const corpCode = params.get("corpCode") ?? undefined;
    if (corpCode === undefined ? !q || q.length > 50 : !/^\d{8}$/.test(corpCode))
      throw new DartError("INVALID_REQUEST", "회사명 또는 종목코드를 입력해 주세요.");
    return Response.json(await search({ q, corpCode }), {
      headers: { "Cache-Control": "public, s-maxage=600" },
    });
  } catch (e) {
    return errorResponse(e);
  }
}
