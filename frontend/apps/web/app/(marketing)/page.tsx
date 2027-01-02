/** `/`: the website. Signed-in people go straight to the app. */

import type { Metadata } from "next"
import { cookies } from "next/headers"
import Link from "next/link"
import { redirect } from "next/navigation"

import { Aura, Button, Container, DotBrain, GlassPages, SourceMark } from "@cortex/ui"

import { Features } from "@/components/marketing/features"
import { Footer } from "@/components/marketing/footer"
import { HowItWorks } from "@/components/marketing/how-it-works"
import { MarketingHeader } from "@/components/marketing/marketing-header"
import { Running } from "@/components/marketing/running"
import { Specimen } from "@/components/marketing/specimen"

export const metadata: Metadata = {
  title: { absolute: "Cortex: ask your documents and see the source" },
  description:
    "Upload documents, ask questions, and read the passage behind the answer. Search by words and by meaning, a knowledge graph, agents, and an MCP server.",
  alternates: { canonical: "/" },
}

export default async function LandingPage() {
  const cookieStore = await cookies()
  if (cookieStore.get("cortex_auth_hint")?.value === "1") {
    redirect("/app/dashboard")
  }

  return (
    <>
      <MarketingHeader />
      <main id="main">
        <Container size="xl" className="flex flex-col gap-24 pb-16 pt-10 lg:gap-36 lg:pt-16">
          <div className="flex flex-col gap-12 lg:gap-20">
            <div className="grid items-center gap-10 lg:grid-cols-[minmax(0,7fr)_minmax(0,5fr)]">
              <div className="animate-rise-in">
                <h1 className="text-5xl leading-none tracking-[-0.055em] sm:text-7xl xl:text-[5.5rem]">
                  Ask your documents. See the line it came from.
                </h1>
                <p className="mt-6 max-w-[36rem] text-pretty text-lg text-muted-foreground">
                  Upload your files and ask in plain language. Cortex answers from them and numbers
                  its sources, so you can read the passage and decide for yourself.
                </p>
                <div className="mt-8 flex flex-wrap gap-3">
                  <Button asChild size="lg">
                    <Link href="/register">Create a workspace</Link>
                  </Button>
                  <Button asChild size="lg" variant="outline">
                    <a href="#example">See it work</a>
                  </Button>
                </div>
              </div>
              <div aria-hidden className="relative mx-auto w-full max-w-sm lg:max-w-none">
                <GlassPages />
                <p className="glass-float absolute bottom-[12%] left-[30%] flex items-center gap-2 rounded-full py-2 pr-4 pl-2.5 text-sm">
                  <SourceMark n={1} />
                  Retrieval Notes.md
                </p>
              </div>
            </div>
            <Specimen />
          </div>

          <HowItWorks />
          <Features />
          <Running />

          <Aura
            tone="green"
            className="reveal grid items-center gap-10 p-4 pb-10 sm:p-5 sm:pb-12 lg:grid-cols-[minmax(0,1fr)_minmax(0,26rem)] lg:p-5"
          >
            <div className="rounded-xl bg-aura-paper/85 p-6 text-aura-ink sm:p-10">
              <h2 className="max-w-2xl text-4xl leading-[1.05] tracking-[-0.045em] sm:text-5xl">
                Bring one document and one question.
              </h2>
              <p className="mt-5">You get your own workspace. You can invite your team later.</p>
              <Link
                href="/register"
                className="mt-8 inline-flex h-12 items-center rounded-full bg-aura-ink px-6 font-medium text-aura-paper transition-transform hover:-translate-y-0.5 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-aura-ink focus-visible:ring-offset-2 focus-visible:ring-offset-aura-paper"
              >
                Create a workspace
              </Link>
            </div>
            <DotBrain className="mx-auto w-64 animate-float sm:w-80" />
          </Aura>
        </Container>
      </main>
      <Footer />
    </>
  )
}
