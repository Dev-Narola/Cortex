"use client"

import { Aura, Aurora, Button, Logo, LogoMark, PageHeader } from "@cortex/ui"

export default function GlobalError({
  error,
  reset,
}: {
  error: Error & { digest?: string }
  reset: () => void
}) {
  // A redirect travels as an error; Next handles it.
  if (error.digest?.startsWith("NEXT_REDIRECT")) {
    throw error
  }
  return (
    <div className="relative isolate flex min-h-dvh flex-col overflow-hidden px-4 py-6 sm:px-10 lg:py-8">
      <Aurora />
      <Logo />
      <main id="main" className="m-auto w-full max-w-xl animate-rise-in py-10">
        <Aura tone="rose" className="flex h-64 items-center justify-center">
          <LogoMark className="h-24" />
        </Aura>
        <div role="alert" className="mt-8">
          <PageHeader
            title="This page stopped working"
            description="An error stopped it from loading. Try again. If it happens again, reload the page or come back later."
          />
          {error.digest ? (
            <p className="mt-3 text-xs text-muted-foreground">
              Code for your admin: <span className="font-mono">{error.digest}</span>
            </p>
          ) : null}
        </div>
        <Button onClick={reset} className="mt-6">
          Try again
        </Button>
      </main>
    </div>
  )
}
