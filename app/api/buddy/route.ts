import { runBuddy, type StreamEvent } from "@/lib/agent/run";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/** POST { sessionId, text } -> text/event-stream of StreamEvent */
export async function POST(req: Request) {
  const { sessionId, text } = (await req.json()) as { sessionId?: string; text?: string };
  if (!sessionId || !text?.trim()) {
    return Response.json({ error: "sessionId and text are required" }, { status: 400 });
  }
  const enc = new TextEncoder();
  const stream = new ReadableStream({
    async start(controller) {
      const emit = (e: StreamEvent) => {
        try {
          controller.enqueue(enc.encode(`data: ${JSON.stringify(e)}\n\n`));
        } catch {
          /* client went away */
        }
      };
      await runBuddy(sessionId, text.trim().slice(0, 500), emit);
      controller.close();
    },
  });
  return new Response(stream, {
    headers: {
      "Content-Type": "text/event-stream; charset=utf-8",
      "Cache-Control": "no-cache, no-transform",
      Connection: "keep-alive",
    },
  });
}
