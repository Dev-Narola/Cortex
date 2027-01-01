"use client"

import { Button, Logo, PageHeader } from "@cortex/ui"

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
    <main id="main" className="mx-auto min-h-dvh max-w-xl px-5 pt-[16vh] pb-12">
      <Logo />
      <div role="alert" className="mt-10 border-t border-foreground pt-5">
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
  )
}
