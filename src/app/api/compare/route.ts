import { toAgentOutput } from "@/lib/agentOutput";
import { findSample, SAMPLES } from "@/lib/samples";

export function GET(request: Request) {
  const id = new URL(request.url).searchParams.get("sample") ?? "";
  const pair = findSample(id);
  if (!pair)
    return Response.json(
      { error: "UNKNOWN_SAMPLE", availableSamples: SAMPLES.map((s) => s.id) },
      { status: 404 },
    );
  return Response.json(toAgentOutput(pair));
}
