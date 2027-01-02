/** The frame of the sign-in pages: the form on the left, what Cortex does on the right. */

import Link from "next/link"
import type { ReactNode } from "react"

import { Aura, DotBrain, Logo, PageHeader, SourceMark } from "@cortex/ui"

export interface AuthLayoutProps {
  title: string
  description?: string
  /** The way to the other page, below the form. */
  link?: { before?: string; href: string; label: string }
  children: ReactNode
}

export function AuthLayout({ title, description, link, children }: AuthLayoutProps) {
  return (
    <div className="grid min-h-dvh flex-1 lg:grid-cols-2">
      <div className="flex min-w-0 flex-col px-4 py-6 sm:px-10 lg:py-8">
        <Link
          href="/"
          aria-label="Cortex home"
          className="self-start rounded-md focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background"
        >
          <Logo />
        </Link>
        <main id="main" className="m-auto w-full max-w-[28rem] animate-rise-in py-10">
          <div className="glass rounded-2xl p-6 sm:p-9">
            <PageHeader title={title} description={description} />
            <div className="mt-8">{children}</div>
          </div>
          {link ? (
            <p className="mt-6 text-center text-sm text-muted-foreground">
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
      <Picture />
    </div>
  )
}

/** One answer with its source. The passage is a sentence of Docs/product.md. */
function Picture() {
  return (
    <Aura
      tone="green"
      aria-hidden="true"
      className="sticky top-3 m-3 hidden h-[calc(100dvh-1.5rem)] flex-col justify-between gap-6 p-8 lg:flex xl:p-12"
    >
      <p className="max-w-[16ch] text-4xl leading-[1.05] tracking-[-0.045em] text-aura-ink xl:text-5xl">
        What if my documents don&apos;t have the answer?
      </p>
      <DotBrain className="mx-auto min-h-0 w-full max-w-md flex-1 animate-float" />
      <div className="rounded-xl bg-aura-paper/90 p-5 text-aura-ink">
        <p className="text-lg font-medium tracking-[-0.02em]">
          Cortex says that it did not find one.{" "}
          <SourceMark n={1} className="relative -top-0.5 align-middle" />
        </p>
        <blockquote className="mt-3 font-serif leading-relaxed">
          So Cortex answers only from your documents, shows the passages it used, and{" "}
          <span className="rounded-[4px] bg-mark box-decoration-clone px-[0.15em]">
            says when it did not find an answer
          </span>
          .
        </blockquote>
        <p className="mt-2 text-xs">product.md, from the documentation of Cortex</p>
      </div>
    </Aura>
  )
}
