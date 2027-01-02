/** Numbers and measures made of dots and ticks. */

import { cn } from "../../utils/cn"

/** Each character as seven rows; the bits of a row are its dots, the last one on the right. */
const GLYPHS: Record<string, number[]> = {
  "0": [14, 17, 17, 17, 17, 17, 14],
  "1": [4, 12, 4, 4, 4, 4, 14],
  "2": [14, 17, 1, 2, 4, 8, 31],
  "3": [31, 2, 4, 2, 1, 17, 14],
  "4": [2, 6, 10, 18, 31, 2, 2],
  "5": [31, 16, 30, 1, 1, 17, 14],
  "6": [6, 8, 16, 30, 17, 17, 14],
  "7": [31, 1, 2, 4, 8, 8, 8],
  "8": [14, 17, 17, 14, 17, 17, 14],
  "9": [14, 17, 17, 15, 1, 2, 12],
  K: [17, 18, 20, 24, 20, 18, 17],
  M: [17, 27, 21, 21, 17, 17, 17],
  B: [30, 17, 17, 30, 17, 17, 30],
  "%": [25, 25, 2, 4, 8, 19, 19],
  ".": [0, 0, 0, 0, 0, 0, 1],
  ",": [0, 0, 0, 0, 0, 1, 2],
  $: [4, 15, 20, 14, 5, 30, 4],
  "<": [2, 4, 8, 16, 8, 4, 2],
  "—": [0, 0, 0, 31, 0, 0, 0],
}

// A line of no length with round ends is a dot, so that a whole number is one path.
const dot = (x: number, y: number) => `M${x + 0.5} ${y + 0.5}h0`

/** A large number in dots. `value` is what a screen reader reads; give the height in `className`. */
export function DotNumber({ value, className }: { value: string; className?: string }) {
  let width = 0
  let path = ""
  for (const char of value) {
    const rows = GLYPHS[char]
    if (!rows) continue
    const columns = char === "." ? 1 : char === "," ? 2 : 5
    rows.forEach((bits, y) => {
      for (let c = 0; c < columns; c++) {
        if ((bits >> (columns - 1 - c)) & 1) path += dot(width + c, y)
      }
    })
    width += columns + 1.2
  }
  return (
    <>
      <span className="sr-only">{value}</span>
      <svg
        aria-hidden="true"
        viewBox={`0 0 ${Math.max(1, width - 1.2)} 7`}
        className={cn("h-10 w-auto max-w-full animate-pop-in", className)}
      >
        <path d={path} stroke="currentColor" strokeWidth="0.72" strokeLinecap="round" />
      </svg>
    </>
  )
}

/** How much of a whole: columns of dots, the done part bright. The number next to it says the same. */
export function DotMeter({ share, className }: { share: number; className?: string }) {
  const columns = 36
  const rows = 3
  // Full and empty only when it is true: 79 of 80 is not all.
  const lit =
    share <= 0
      ? 0
      : share >= 1
        ? columns
        : Math.min(columns - 1, Math.max(1, Math.round(share * columns)))
  const draw = (from: number, to: number) => {
    let path = ""
    for (let x = from; x < to; x++) for (let y = 0; y < rows; y++) path += dot(x, y)
    return path
  }
  return (
    <svg
      aria-hidden="true"
      viewBox={`0 0 ${columns} ${rows}`}
      className={cn("w-full", className)}
      stroke="currentColor"
      strokeLinecap="round"
    >
      <path d={draw(0, lit)} strokeWidth="0.62" />
      <path d={draw(lit, columns)} strokeWidth="0.3" opacity="0.7" />
    </svg>
  )
}

/** A row of thin lines, like a ruler, with one of them (from 1) tall and bright. */
export function TickScale({
  count,
  at,
  className,
}: { count: number; at: number; className?: string }) {
  let path = ""
  for (let i = 1; i <= count; i++) if (i !== at) path += `M${i * 4 - 2} ${i % 5 === 0 ? 8 : 10}V20`
  return (
    <svg
      aria-hidden="true"
      viewBox={`0 0 ${count * 4} 20`}
      preserveAspectRatio="none"
      className={cn("h-9 w-full", className)}
      stroke="currentColor"
      strokeLinecap="round"
    >
      <path d={path} strokeWidth="1" vectorEffect="non-scaling-stroke" opacity="0.7" />
      <path
        d={`M${at * 4 - 2} 1V20`}
        strokeWidth="3"
        vectorEffect="non-scaling-stroke"
        className="animate-pulse"
      />
    </svg>
  )
}
