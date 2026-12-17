/**
 * Food photos. Swiggy MCP's `imageUrl` comes first (a full URL, or an image id on
 * Swiggy's CDN). Where Swiggy gives none, a free-licence stock photo for the dish type
 * is used (public/food/, credits in public/food/CREDITS.md). Safe on client and server.
 */

const SWIGGY_CDN = "https://media-assets.swiggy.com/swiggy/image/upload/fl_lossy,f_auto,q_auto";

/** Stock photo per dish type, matched on the dish or cuisine words. First match wins. */
const STOCK: [RegExp, string][] = [
  [/biryani|pulao|pulav/i, "biryani"],
  [/khichdi|khichri/i, "khichdi"],
  [/fried rice/i, "friedrice"],
  [/noodle|chow ?mein|hakka|schezwan|szechuan|manchurian|chinese|wok/i, "noodles"],
  [/momo|dumpling/i, "momos"],
  [/pav ?bhaji|bhaji/i, "pavbhaji"],
  [/chole|bhature|kulcha/i, "chole"],
  [/dosa|uttapam|south indian|udupi/i, "dosa"],
  [/idli|vada|sambar|upma/i, "idli"],
  [/paratha|parotta/i, "paratha"],
  [/roll|wrap|frankie|kathi/i, "roll"],
  [/shawarma|falafel|lebanese/i, "shawarma"],
  [/pizza|italian/i, "pizza"],
  [/pasta/i, "pizza"],
  [/burger|fries|american/i, "burger"],
  [/sandwich|toast|sub\b/i, "sandwich"],
  [/salad|bowl|healthy|protein|keto|diet|eatright/i, "bowl"],
  [/paneer/i, "paneer"],
  [/dal|rajma|chawal|kadhi|rice/i, "dalrice"],
  [/chicken|mutton|butter|curry|kadai|korma|tikka|kebab|tandoor|mughlai/i, "curry"],
  [/jamun|dessert|sweet|cake|brownie|ice ?cream|kheer|halwa|shake/i, "dessert"],
  [/thali|meal|combo|gujarati|rajasthani|north indian|punjabi|home ?style|ghar/i, "thali"],
];

/** Which stock photos exist in public/food/ (dessert and paratha have none yet). */
export const STOCK_AVAILABLE = new Set([
  "biryani", "thali", "paneer", "dosa", "idli", "roll", "noodles", "friedrice", "khichdi",
  "dalrice", "pizza", "burger", "bowl", "momos", "chole", "sandwich",
  "curry", "pavbhaji", "shawarma",
]);

export function stockCategory(...words: (string | null | undefined)[]): string | null {
  const text = words.filter(Boolean).join(" ");
  for (const [re, cat] of STOCK) if (re.test(text) && STOCK_AVAILABLE.has(cat)) return cat;
  return null;
}

export function stockImage(...words: (string | null | undefined)[]): string | null {
  const cat = stockCategory(...words);
  return cat ? `/food/${cat}.jpg` : null;
}

/** A Swiggy imageUrl as a usable src: full URLs and local paths pass through, ids go to the CDN. */
export function swiggyImage(imageUrl: string | null | undefined, width = 400): string | null {
  if (!imageUrl || typeof imageUrl !== "string") return null;
  const v = imageUrl.trim();
  if (!v) return null;
  if (/^https?:\/\//i.test(v) || v.startsWith("/")) return v;
  return `${SWIGGY_CDN},w_${width}/${v.replace(/^\/+/, "")}`;
}

export function foodImage(opts: { imageUrl?: string | null; name?: string | null; hint?: string | null; width?: number }) {
  return swiggyImage(opts.imageUrl, opts.width) ?? stockImage(opts.name, opts.hint);
}
