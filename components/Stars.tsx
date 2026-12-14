"use client";

export default function Stars({
  value,
  onRate,
  size = 26,
  label,
}: {
  value: number | null;
  onRate?: (n: number) => void;
  size?: number;
  label?: string;
}) {
  return (
    <div className="stars" role="radiogroup" aria-label={label ?? "Rating"}>
      {[1, 2, 3, 4, 5].map((n) => (
        <button
          key={n}
          type="button"
          role="radio"
          aria-checked={value === n}
          aria-label={`${n} star${n > 1 ? "s" : ""}`}
          className={`star ${value != null && n <= value ? "on" : ""}`}
          style={{ fontSize: size }}
          disabled={!onRate}
          onClick={() => onRate?.(n)}
        >
          ★
        </button>
      ))}
    </div>
  );
}
