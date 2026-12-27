import { toAgentOutput } from "@/lib/agentOutput";
import { DartError, errorResponse } from "@/lib/dart/client";
import { loadComparison } from "@/lib/dart/service";

export const maxDuration = 60;

export async function GET(request: Request) {
  try {
    const params = new URL(request.url).searchParams;
    const corpCode = params.get("corpCode") ?? "";
    const original = params.get("original") ?? "";
    const revised = params.get("revised") ?? "";
    const scope = params.get("scope");
    const question = params.get("question")?.trim() ?? "";
    if (
      !/^\d{8}$/.test(corpCode) || !/^\d{14}$/.test(original) || !/^\d{14}$/.test(revised) ||
      (scope !== null && scope !== "consolidated" && scope !== "separate") || question.length > 300
    )
      throw new DartError("INVALID_REQUEST", "corpCode(8자리), original과 revised(접수번호 14자리)를 확인해 주세요.");
    const pair = await loadComparison(corpCode, original, revised, scope);
    // engineInput은 화면이 같은 엔진으로 다시 계산할 때 쓰는 입력이다.
    return Response.json(
      { ...toAgentOutput(pair, question || undefined), engineInput: pair },
      { headers: { "Cache-Control": "public, s-maxage=86400" } },
    );
  } catch (e) {
    return errorResponse(e);
  }
}
