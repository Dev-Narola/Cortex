import Link from "next/link"

import { Button, Logo, PageHeader } from "@cortex/ui"

export default function NotFound() {
  return (
    <main id="main" className="mx-auto min-h-dvh max-w-xl px-5 pt-[16vh] pb-12">
      <Logo />
      <div className="mt-10 border-t border-foreground pt-5">
        <PageHeader
          title="There is no page at this address"
          description="The link may be old, or the address may have a typing mistake. Go to the start page and look from there."
        />
      </div>
      <Button asChild className="mt-6">
        <Link href="/">Go to the start page</Link>
      </Button>
    </main>
  )
}
