/** The frame of the sign-in pages: the form on the left, what Cortex does on the right. */

import Link from "next/link"
import type { ReactNode } from "react"

import { Logo, PageHeader, SourceMark } from "@cortex/ui"

export interface AuthLayoutProps {
  title: string
  description?: string
  /** The way to the other page, below the form. */
  link?: { before?: string; href: string; label: string }
  children: ReactNode
}

export function AuthLayout({ title, description, link, children }: AuthLayoutProps) {
  return (
    <div className="grid min-h-dvh flex-1 lg:grid-cols-[34rem_minmax(0,1fr)]">
      <div className="flex min-w-0 flex-col px-5 py-6 sm:px-10 lg:px-16 lg:py-8">
        <Link
          href="/"
          aria-label="Cortex home"
          className="self-start rounded-md focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background"
        >
          <Logo />
        </Link>
        <main id="main" className="w-full max-w-[26rem] animate-rise-in pt-12 pb-12 sm:pt-[14vh]">
          <PageHeader title={title} description={description} />
          <div className="mt-8">{children}</div>
          {link ? (
            <p className="mt-8 border-t border-border pt-4 text-sm text-muted-foreground">
              {link.before}{" "}
              <Link
                href={link.href as never}
                className="rounded-sm font-medium text-brand-ink underline-offset-4 hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
              >
                {link.label}
              </Link>
            </p>
          ) : null}
        </main>
      </div>
      <Specimen />
    </div>
  )
}

/** One answer with its source. The passage is a sentence of Docs/product.md. */
function Specimen() {
  return (
    <div
      aria-hidden="true"
      className="hidden items-center border-l border-border bg-background-2 px-12 lg:flex xl:px-20"
    >
      <div className="max-w-[30rem]">
        <p className="text-sm text-muted-foreground">
          What happens when my documents don&apos;t have the answer?
        </p>
        <p className="mt-3 text-xl font-medium leading-snug">
          Cortex says that it did not find one.{" "}
          <SourceMark n={1} className="relative -top-0.5 align-middle" />
        </p>
        <div className="mt-10 flex gap-3 border-t border-foreground pt-4">
          <SourceMark n={1} className="mt-px" />
          <div>
            <p className="text-xs leading-5 text-muted-foreground">
              product.md, from the documentation of Cortex
            </p>
            <blockquote className="mt-2 font-serif text-base leading-relaxed">
              So Cortex answers only from your documents, shows the passages it used, and{" "}
              <span className="marker">says when it did not find an answer</span>.
            </blockquote>
          </div>
        </div>
      </div>
    </div>
  )
}
