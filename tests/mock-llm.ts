/**
 * Scripted stand-in for the Claude Messages API and the OpenAI Chat Completions API.
 * It "plays" a sensible agent by reading the transcript it is sent, so the real
 * adapters, the tool loop and the tool-result plumbing all get exercised.
 */
import http from "node:http";

type Step = { kind: "user"; text: string } | { kind: "result"; name: string; content: any };

function decide(trailing: Step[]): { text?: string; call?: { name: string; args: any } } {
  const last = trailing[trailing.length - 1];
  if (!last) return { text: "Hi" };
  if (last.kind === "user") {
    const pick = last.text.match(/\((o\d+)\)/);
    if (pick) return { call: { name: "add_to_drop", args: { optionId: pick[1] } } };
    return { call: { name: "find_dishes", args: { query: "chilli paneer", maxPrice: 150 } } };
  }
  switch (last.name) {
    case "find_dishes": {
      const ids = (last.content.candidates ?? [])
        .filter((c: any) => c.slotEligible && !c.needsCustomisation)
        .slice(0, 3)
        .map((c: any) => c.optionId);
      return { call: { name: "show_options", args: { optionIds: ids } } };
    }
    case "show_options":
      return { text: "Yeh rahe options that make the drop." };
    case "add_to_drop":
      return last.content.added ? { call: { name: "find_and_apply_best_coupon", args: {} } } : { text: "Couldn't add that." };
    case "find_and_apply_best_coupon":
      return { text: `Added! Coupon ${last.content.applied} saved Rs ${last.content.discount}.` };
  }
  return { text: "ok" };
}

export function startMockLlm(): Promise<{ url: string; requests: any[]; close: () => Promise<void> }> {
  const requests: any[] = [];
  let n = 0;
  const server = http.createServer((req, res) => {
    let body = "";
    req.on("data", (c) => (body += c));
    req.on("end", () => {
      const j = JSON.parse(body);
      requests.push({ path: req.url, headers: req.headers, body: j });
      res.writeHead(200, { "Content-Type": "application/json" });

      if (req.url === "/v1/messages") {
        // Anthropic: map tool_use ids -> names, collect trailing user/tool_result blocks
        const names = new Map<string, string>();
        for (const m of j.messages) {
          if (m.role === "assistant") for (const b of m.content) if (b.type === "tool_use") names.set(b.id, b.name);
        }
        const lastMsg = j.messages[j.messages.length - 1];
        const trailing: Step[] =
          typeof lastMsg.content === "string"
            ? [{ kind: "user", text: lastMsg.content }]
            : lastMsg.content.map((b: any) => ({ kind: "result", name: names.get(b.tool_use_id)!, content: JSON.parse(b.content) }));
        const d = decide(trailing);
        const content = d.call
          ? [{ type: "tool_use", id: `toolu_${++n}`, name: d.call.name, input: d.call.args }]
          : [{ type: "text", text: d.text }];
        return res.end(JSON.stringify({ id: `msg_${n}`, role: "assistant", content, stop_reason: d.call ? "tool_use" : "end_turn" }));
      }

      if (req.url === "/chat/completions") {
        const names = new Map<string, string>();
        for (const m of j.messages) for (const c of m.tool_calls ?? []) names.set(c.id, c.function.name);
        const trailing: Step[] = [];
        for (let i = j.messages.length - 1; i >= 0; i--) {
          const m = j.messages[i];
          if (m.role === "tool") trailing.unshift({ kind: "result", name: names.get(m.tool_call_id)!, content: JSON.parse(m.content) });
          else if (m.role === "user") {
            trailing.unshift({ kind: "user", text: m.content });
            break;
          } else break;
        }
        const d = decide(trailing);
        const message = d.call
          ? { role: "assistant", content: null, tool_calls: [{ id: `call_${++n}`, type: "function", function: { name: d.call.name, arguments: JSON.stringify(d.call.args) } }] }
          : { role: "assistant", content: d.text };
        return res.end(JSON.stringify({ choices: [{ index: 0, message, finish_reason: d.call ? "tool_calls" : "stop" }] }));
      }
      res.end("{}");
    });
  });
  return new Promise((resolve) =>
    server.listen(0, "127.0.0.1", () => {
      const { port } = server.address() as { port: number };
      resolve({ url: `http://127.0.0.1:${port}`, requests, close: () => new Promise((r) => server.close(() => r())) });
    }),
  );
}
