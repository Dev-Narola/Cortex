import { Logo } from "@cortex/ui"

export default function Loading() {
  return (
    <output aria-label="Loading" className="flex min-h-dvh items-center justify-center">
      <Logo size="lg" showText={false} className="animate-pulse" />
    </output>
  )
}
