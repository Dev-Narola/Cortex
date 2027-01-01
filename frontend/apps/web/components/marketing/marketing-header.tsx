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
  "flex min-h-12 items-center text-base focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"

export function MarketingHeader() {
  const followedLink = useRef(false)

  return (
    <header className="border-b border-border" data-testid="marketing-header">
      <Container size="xl" className="flex h-16 items-center gap-2">
        <Link
          href="/"
          aria-label="Cortex home"
          className="mr-auto inline-flex min-h-11 items-center rounded-md focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
        >
          <Logo size="md" />
        </Link>

        <nav aria-label="Marketing navigation" className="mr-6 hidden gap-8 text-sm md:flex">
          {SECTION_LINKS.map((l) => (
            <a
              key={l.href}
              href={l.href}
              className="inline-flex min-h-11 items-center rounded-sm text-muted-foreground hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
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
              <nav aria-label="Menu" className="flex flex-col divide-y divide-divider">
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
      </Container>
    </header>
  )
}
