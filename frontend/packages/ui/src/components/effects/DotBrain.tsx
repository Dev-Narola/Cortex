/** DotBrain: a brain drawn in dots, the cortex in the name. Single dots light up like a passage that was found. */

import { cn } from "../../utils/cn"

/** `o` a dot, `.` a small dot beside a fold, `*` a dot that lights up. Every second row is moved by half a dot. */
const ROWS = [
  "                o..ooo. o",
  "            oo*o. ooo. *ooo .",
  "          ooo..oo ooo. oooo oooo",
  "         .o.   . ooo. oooo ooooo",
  "       *o    oo   ooo .ooo .oooo. *",
  "     oooo. .ooo.. ooo  ooo .oooo ooo",
  "     oooooooooooo. ooo. ooo  ooo.  .o",
  "   oo.oooooo.oooo .ooo oooo. .   . oo",
  "   o    ooo    .o  oo. .ooo.   .. .oo.",
  "    .o. .  .o. * .oo. oooo. .oooo     .",
  "  o.oooo  .ooooo .oo .oooo .oooooo...oooo",
  " oooooooooooooo. oo. ooooo*ooooooooooooo",
  "  oooooooooooooo .oo .ooooo oo.oooooooooo",
  " *o. .oooo. .ooo ooo ooooo .   .ooo. .ooo",
  " o.  . .o. .  oo. oo. ooo. o.oo. o  .   .*",
  "   ooo    oo. o  ooo .o.  ooooo.  .ooo.",
  " oooooo..*ooooo .oo. ..  .oooooooooooooooo",
  " oooooooooooooooooo.  .oooooooooo*ooooooo",
  "  oooooooo....ooo.   .ooooooo.   .ooooooo",
  "  ooooo.          .ooooooo.o  .o. oo.. .",
  "   ooo  ..ooooooooooooo..  .ooooo.    .o",
  "    *ooooooooooo*ooo.   .oooooooooooo.o",
  "      ooooo.   ..oo.  .o*ooo.......",
  "       oo   ...     ooooo.     .   .o",
  "        o .oooooo..oooooo  .oooooooooo",
  "        oooooooooooooooooo............",
  "         *oooooooooooooooooooo*ooooooo*",
  "           ooooooooo  ooo.............",
  "                       ooooooooooooooo",
  "                       oo...........",
  "                        ooooooooooo",
  "                        ooo",
  "                         ooo",
  "                        ooo",
  "                         ooo",
  "                         ooo",
]

interface Dot {
  x: number
  y: number
}

const dots: Record<string, Dot[]> = { o: [], ".": [], "*": [] }
ROWS.forEach((row, r) => {
  ;[...row].forEach((char, c) => dots[char]?.push({ x: c * 2 + (r % 2) + 1, y: r * 1.8 + 1 }))
})

// A line of no length with round ends is a dot, so that hundreds of them are one path.
const path = (list: Dot[] = []) => list.map(({ x, y }) => `M${x} ${y.toFixed(1)}h0`).join("")

const BIG = path(dots.o)
const SMALL = path(dots["."])

export function DotBrain({ className }: { className?: string }) {
  return (
    <svg
      aria-hidden="true"
      viewBox="0 0 86 65"
      className={cn("h-auto", className)}
      stroke="currentColor"
      strokeLinecap="round"
    >
      <path d={BIG} strokeWidth="1.2" />
      <path d={SMALL} strokeWidth="0.8" opacity="0.5" />
      {dots["*"]?.map(({ x, y }, i) => (
        <circle
          key={`${x}-${y}`}
          cx={x}
          cy={y}
          r="1.5"
          style={{ "--i": (i * 7) % 16 } as React.CSSProperties}
          className="twinkle fill-mark stroke-none"
        />
      ))}
    </svg>
  )
}
