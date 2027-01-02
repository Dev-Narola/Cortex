/** GlassPages: sheets of glass with lines of text, one line marked. What Cortex does, as a picture. */

import { cn } from "../../utils/cn"
import { Orb } from "./Orb"

const SHEETS = [
  { place: "left-[8%] top-[16%] -rotate-12 [animation-delay:-2s]", marked: -1 },
  { place: "left-[27%] top-[8%] rotate-3 [animation-delay:-4s]", marked: -1 },
  { place: "left-[40%] top-[24%] rotate-[14deg]", marked: 3 },
]
const LINES = ["w-3/5", "w-full", "w-11/12", "w-4/5", "w-full", "w-2/3"]

export function GlassPages({ className }: { className?: string }) {
  return (
    <div aria-hidden className={cn("relative aspect-square", className)}>
      <Orb tone="orange" className="absolute left-0 top-[2%] w-[38%] animate-breathe" />
      <Orb
        tone="green"
        className="absolute bottom-[6%] right-[2%] w-[46%] animate-breathe [animation-delay:-2s]"
      />
      <Orb tone="blue" className="absolute bottom-[10%] left-[14%] w-[20%] animate-breathe" />
      {SHEETS.map(({ place, marked }) => (
        <div key={place} className={cn("absolute w-[46%] animate-float", place)}>
          <div className="glass-sheet flex aspect-[3/4] flex-col gap-[7%] rounded-xl p-[14%]">
            {LINES.map((width, i) => (
              <span
                // biome-ignore lint/suspicious/noArrayIndexKey: a fixed drawing
                key={i}
                className={cn(
                  "h-[6%] rounded-full",
                  i === marked ? "w-full bg-mark" : cn("bg-foreground/20", width),
                )}
              />
            ))}
          </div>
        </div>
      ))}
    </div>
  )
}
