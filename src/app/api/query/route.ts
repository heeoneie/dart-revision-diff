import { toAgentOutput } from "@/lib/agentOutput";
import { resolvePair } from "@/lib/query";
import { findSample, SAMPLES } from "@/lib/samples";

export async function POST(request: Request) {
  const body: unknown = await request.json().catch(() => null);
  const { sample, question } = (body ?? {}) as { sample?: unknown; question?: unknown };
  if (typeof question !== "string" || !question.trim() || question.length > 300)
    return Response.json({ error: "INVALID_QUESTION", message: "question은 1~300자 문자열이어야 합니다." }, { status: 400 });
  const current = typeof sample === "string" ? findSample(sample) : undefined;
  // 질문에 회사가 적혀 있으면 sample보다 우선한다. 둘 이상이면 답변에서 되묻는다.
  const pair = resolvePair(question, current ?? null) ?? current;
  if (!pair || (sample !== undefined && !current))
    return Response.json(
      { error: "UNKNOWN_SAMPLE", availableSamples: SAMPLES.map((s) => s.id) },
      { status: 404 },
    );
  return Response.json(toAgentOutput(pair, question.trim()));
}
