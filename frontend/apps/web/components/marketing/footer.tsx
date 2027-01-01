import Link from "next/link"

import { Container, Logo } from "@cortex/ui"

import { SECTION_LINKS } from "./links"

const LINK =
  "inline-flex min-h-11 items-center rounded-sm text-muted-foreground hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"

export function Footer() {
  return (
    <footer className="border-t border-border" data-testid="marketing-footer">
      <Container
        size="xl"
        className="flex flex-col gap-4 py-8 text-sm md:flex-row md:items-center md:justify-between"
      >
        <div className="flex items-center gap-4">
          <Logo size="sm" />
          <p className="text-xs text-faint">© {new Date().getFullYear()}</p>
        </div>
        <nav aria-label="Footer" className="flex flex-wrap gap-x-6">
          {SECTION_LINKS.map((l) => (
            <a key={l.href} href={l.href} className={LINK}>
              {l.label}
            </a>
          ))}
          <Link href="/login" className={LINK}>
            Log in
          </Link>
          <Link href="/register" className={LINK}>
            Create a workspace
          </Link>
        </nav>
      </Container>
    </footer>
  )
}
