"use client"

import Link from "next/link"
import { useRef } from "react"

import {
  Button,
  Container,
  Drawer,
  DrawerBody,
  DrawerClose,
  DrawerContent,
  DrawerHeader,
  DrawerTitle,
  DrawerTrigger,
  Icon,
  Logo,
} from "@cortex/ui"

import { SECTION_LINKS } from "./links"

const MENU_LINK =
  "flex min-h-12 items-center rounded-full px-4 text-base hover:bg-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"

export function MarketingHeader() {
  const followedLink = useRef(false)

  return (
    <header className="sticky top-3 z-40 mt-3" data-testid="marketing-header">
      <Container size="xl">
        <div className="glass-float flex h-16 items-center gap-1 rounded-full pr-2.5 pl-5 sm:gap-2">
          <Link
            href="/"
            aria-label="Cortex home"
            className="mr-auto inline-flex min-h-11 items-center rounded-md focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
          >
            <Logo size="md" />
          </Link>

          <nav aria-label="Marketing navigation" className="mr-2 hidden text-sm md:flex lg:mr-6">
            {SECTION_LINKS.map((l) => (
              <a
                key={l.href}
                href={l.href}
                className="inline-flex min-h-11 items-center rounded-full px-4 text-muted-foreground transition-colors hover:bg-muted hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
              >
                {l.label}
              </a>
            ))}
          </nav>

          <Button asChild variant="ghost" className="hidden md:inline-flex">
            <Link href="/login">Log in</Link>
          </Button>
          <Button asChild>
            <Link href="/register">Get started</Link>
          </Button>

          <Drawer>
            <DrawerTrigger asChild>
              <Button variant="ghost" size="icon" aria-label="Open menu" className="md:hidden">
                <Icon name="Menu" />
              </Button>
            </DrawerTrigger>
            <DrawerContent
              aria-describedby={undefined}
              onCloseAutoFocus={(e) => {
                // Focus going back to the button would scroll the page away from the section.
                if (followedLink.current) e.preventDefault()
                followedLink.current = false
              }}
            >
              <DrawerHeader className="flex-row items-center justify-between space-y-0">
                <DrawerTitle>Menu</DrawerTitle>
                <DrawerClose asChild>
                  <Button variant="ghost" size="icon" aria-label="Close menu">
                    <Icon name="X" />
                  </Button>
                </DrawerClose>
              </DrawerHeader>
              <DrawerBody>
                <nav aria-label="Menu" className="-mx-4 flex flex-col">
                  {SECTION_LINKS.map((l) => (
                    <DrawerClose asChild key={l.href}>
                      <a
                        href={l.href}
                        onClick={() => {
                          followedLink.current = true
                        }}
                        className={MENU_LINK}
                      >
                        {l.label}
                      </a>
                    </DrawerClose>
                  ))}
                  <Link href="/login" className={MENU_LINK}>
                    Log in
                  </Link>
                </nav>
              </DrawerBody>
            </DrawerContent>
          </Drawer>
        </div>
      </Container>
    </header>
  )
}
