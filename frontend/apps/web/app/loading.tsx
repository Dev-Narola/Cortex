import { LogoMark } from "@cortex/ui"

export default function Loading() {
  return (
    <output aria-label="Loading" className="flex min-h-dvh items-center justify-center">
      <LogoMark isThinking className="h-14" />
    </output>
  )
}
