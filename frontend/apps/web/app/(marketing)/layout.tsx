/** Public pages (landing, auth). Each page has its own `<main id="main">`, the skip-link target. */

export default function MarketingLayout({ children }: { children: React.ReactNode }) {
  return <div className="flex min-h-screen flex-col bg-background text-foreground">{children}</div>
}
