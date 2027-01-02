import { LogoMark } from "@cortex/ui"

export default function AppLoading() {
  return (
    <output aria-label="Loading" className="flex min-h-[50vh] items-center justify-center">
      <LogoMark isThinking className="h-12" />
    </output>
  )
}
