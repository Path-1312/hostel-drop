/**
 * Offline planner: a small rule-based stand-in for the LLM, for when no API key is
 * set (or the network dies during filming). It calls the SAME tools in the same
 * order, so every Swiggy MCP call is still real (or replayed from fixtures).
 * The UI labels replies from it "offline planner", so the video stays honest.
 */
import type { LlmProvider, ToolDef, Turn, ToolResultMsg, ToolCall } from "./types";

type Phase = "idle" | "searched" | "retried" | "shown" | "added" | "coupon" | "simple";

const WORD_MAP: [RegExp, string][] = [
  [/\bspicy|teekha|chatpata\b/i, "chilli paneer"],
  [/\blight|halka|not heavy\b/i, "khichdi"],
  [/\bhealthy|protein\b/i, "salad"],
  [/\bfilling|full meal|proper meal|ghar jaisa|home style\b/i, "thali"],
  [/\bsouth indian\b/i, "masala dosa"],
  [/\bchinese\b/i, "schezwan noodles"],
];
const RETRY_MAP: Record<string, string> = {
  "chilli paneer": "schezwan",
  khichdi: "dal rice",
  salad: "bowl",
  thali: "meals",
  "masala dosa": "idli",
  "schezwan noodles": "fried rice",
};
const STOP =
  /\b(i|im|i'm|want|wanna|need|get|me|some|something|a|an|the|for|to|in|on|at|my|drop|slot|dinner|lunch|tonight|please|pls|order|under|below|within|upto|up|less|than|rs|inr|veg|vegetarian|only|and|with|of|budget|tak|roommate|roomie|friend|two|bhai|yaar|kuch|chahiye|\d+:\d+|pm|am|\d+)\b/gi;

export function parseRequest(text: string) {
  const t = text.toLowerCase();
  const budget =
    t.match(/(?:under|below|less than|within|upto|up to|max|budget|<)\s*(?:of\s*)?(?:rs\.?|₹|inr)?\s*(\d{2,4})/) ??
    t.match(/(?:rs\.?|₹|inr)\s*(\d{2,4})/);
  const maxPrice = budget ? Number(budget[1]) : null;
  const vegOnly = /\b(veg|vegetarian)\b/.test(t) && !/non[\s-]?veg/.test(t);
  let query = WORD_MAP.find(([re]) => re.test(t))?.[1];
  if (!query) {
    query = t.replace(/₹/g, " ").replace(STOP, " ").replace(/[^a-z\s]/g, " ").replace(/\s+/g, " ").trim();
  }
  if (!query) query = "thali";
  const forTwo = /\b(for two|for 2|x2|2 plates|two plates|me and my \w+|with my \w+)\b/.test(t);
  const qty = forTwo ? 2 : 1;
  // "under 300 for me and my roommate" is a total: search at Rs 150 per dish
  return { query, maxPrice: maxPrice && forTwo ? Math.floor(maxPrice / 2) : maxPrice, vegOnly, qty };
}

export class OfflineProvider implements LlmProvider {
  readonly name = "offline";
  private phase: Phase = "idle";
  private lastUser = "";
  private lastResults: Record<string, any> = {};
  private req = parseRequest("");
  private pendingOption: string | null = null;
  private n = 0;

  addUser(text: string) {
    this.lastUser = text;
    this.phase = "idle";
  }

  addToolResults(results: ToolResultMsg[]) {
    for (const r of results) {
      try {
        this.lastResults[r.name] = JSON.parse(r.content);
      } catch {
        this.lastResults[r.name] = { error: r.content };
      }
    }
  }

  /** " under ₹120" or " at ₹150 each (₹300 for two)" */
  private budgetText(): string {
    const { maxPrice, qty } = this.req;
    if (!maxPrice) return "";
    return qty === 2 ? ` at up to ₹${maxPrice} each (₹${maxPrice * 2} for two)` : ` under ₹${maxPrice}`;
  }

  private searchNote(n: number): string {
    return `${n} "${this.req.query}" pick${n > 1 ? "s" : ""}${this.budgetText()}${this.req.vegOnly ? ", veg" : ""} that make${n > 1 ? "" : "s"} the Drop`;
  }

  private call(name: string, args: Record<string, any> = {}): Turn {
    const c: ToolCall = { id: `off_${++this.n}`, name, args };
    return { text: "", calls: [c] };
  }
  private say(text: string): Turn {
    this.phase = "idle";
    return { text, calls: [] };
  }

  async next(_system: string, _tools: ToolDef[]): Promise<Turn> {
    const t = this.lastUser.toLowerCase();
    switch (this.phase) {
      case "idle": {
        const pick = t.match(/\b(o\d+)\b/);
        if (/^(yes|haan|ha|ok|sure|replace)/.test(t) && this.pendingOption) {
          this.phase = "added";
          const id = this.pendingOption;
          this.pendingOption = null;
          return this.call("add_to_drop", { optionId: id, replaceCart: true });
        }
        if (pick) {
          this.phase = "added";
          return this.call("add_to_drop", { optionId: pick[1], quantity: this.req.qty });
        }
        if (/\b(clear|empty|start over|reset)\b/.test(t)) {
          this.phase = "simple";
          return this.call("clear_cart");
        }
        if (/\b(show|view|my) cart\b/.test(t)) {
          this.phase = "simple";
          return this.call("view_cart");
        }
        this.req = parseRequest(this.lastUser);
        this.phase = "searched";
        return this.call("find_dishes", {
          query: this.req.query,
          ...(this.req.maxPrice ? { maxPrice: this.req.maxPrice } : {}),
          ...(this.req.vegOnly ? { vegOnly: true } : {}),
        });
      }

      case "searched":
      case "retried": {
        const r = this.lastResults.find_dishes ?? {};
        const good = (r.candidates ?? []).filter((c: any) => c.slotEligible === true && !c.needsCustomisation);
        if (!good.length && this.phase === "searched" && RETRY_MAP[this.req.query]) {
          this.phase = "retried";
          this.req = { ...this.req, query: RETRY_MAP[this.req.query] };
          return this.call("find_dishes", {
            query: this.req.query,
            ...(this.req.maxPrice ? { maxPrice: this.req.maxPrice } : {}),
            ...(this.req.vegOnly ? { vegOnly: true } : {}),
          });
        }
        if (!good.length) {
          return this.say(
            r.error
              ? /demo mode/i.test(r.error)
                ? r.error
                : `Swiggy search failed: ${r.error}`
              : `No "${this.req.query}"${this.budgetText()} makes the Drop right now. Try a higher budget or another dish?`,
          );
        }
        this.phase = "shown";
        const top = good.slice(0, 3);
        return this.call("show_options", {
          optionIds: top.map((c: any) => c.optionId),
          why: top.map((c: any) =>
            [
              this.req.maxPrice && c.price != null && this.req.maxPrice - c.price >= 10 ? `₹${this.req.maxPrice - c.price} under budget` : null,
              c.bestseller ? "bestseller" : null,
              c.rating ? `rated ${c.rating}` : null,
              this.req.qty === 2 ? "x2 for you both" : null,
            ]
              .filter(Boolean)
              .join(" · "),
          ),
          note: this.searchNote(good.length),
        });
      }

      case "shown":
        return this.say(`Searched "${this.req.query}"${this.budgetText()}${this.req.vegOnly ? ", veg only" : ""}. Tap one to add it to the Drop.`);

      case "added": {
        const r = this.lastResults.add_to_drop ?? {};
        if (r.needsConfirmation) {
          this.pendingOption = (this.lastUser.match(/\b(o\d+)\b/) ?? [])[1] ?? null;
          return this.say(`${r.message?.split(". Ask")[0] ?? "Your cart has another restaurant."}. Replace it? (yes / no)`);
        }
        if (r.error) return this.say(r.error);
        this.phase = "coupon";
        return this.call("find_and_apply_best_coupon");
      }

      case "coupon": {
        const add = this.lastResults.add_to_drop ?? {};
        const c = this.lastResults.find_and_apply_best_coupon ?? {};
        const saving = c.applied && c.discount > 0 ? ` Coupon ${c.applied} saved ₹${c.discount}.` : "";
        return this.say(
          `Done: ${add.added ?? "added"} is in your ${add.drop?.label ?? ""} Drop.${saving} Tap Review & join when you're ready.`.replace(/\s+/g, " "),
        );
      }

      case "simple": {
        const v = this.lastResults.view_cart ?? this.lastResults.clear_cart ?? {};
        if (v.cleared) return this.say("Cart cleared. What are you in the mood for?");
        const items = v.cart?.items?.join(", ");
        return this.say(items ? `Your cart: ${items}.` : "Your cart is empty.");
      }
    }
    return this.say("Tell me what you feel like eating and your budget.");
  }
}
