import Link from "next/link"

import { Aura, Aurora, Button, DotNumber, Logo, PageHeader } from "@cortex/ui"

export default function NotFound() {
  return (
    <div className="relative isolate flex min-h-dvh flex-col overflow-hidden px-4 py-6 sm:px-10 lg:py-8">
      <Aurora />
      <Logo />
      <main id="main" className="m-auto w-full max-w-xl animate-rise-in py-10">
        <Aura tone="orange" className="flex h-64 items-center justify-center">
          <DotNumber value="404" className="h-24 sm:h-28" />
        </Aura>
        <PageHeader
          className="mt-8"
          title="There is no page at this address"
          description="The link may be old, or the address may have a typing mistake. Go to the start page and look from there."
        />
        <Button asChild className="mt-6">
          <Link href="/">Go to the start page</Link>
        </Button>
      </main>
    </div>
  )
}
