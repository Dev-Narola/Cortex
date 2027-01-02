/** Public pages (landing, auth). Each page has its own `<main id="main">`, the skip-link target. */

import { Aurora } from "@cortex/ui"

export default function MarketingLayout({ children }: { children: React.ReactNode }) {
  return (
    <div className="relative isolate flex min-h-screen flex-col bg-background text-foreground">
      <Aurora className="fixed" />
      {children}
    </div>
  )
}
