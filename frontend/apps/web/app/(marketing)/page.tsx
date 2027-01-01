/** `/`: the website. Signed-in people go straight to the app. */

import type { Metadata } from "next"
import { cookies } from "next/headers"
import Link from "next/link"
import { redirect } from "next/navigation"

import { Button, Container } from "@cortex/ui"

import { Features } from "@/components/marketing/features"
import { Footer } from "@/components/marketing/footer"
import { HowItWorks } from "@/components/marketing/how-it-works"
import { MarketingHeader } from "@/components/marketing/marketing-header"
import { Running } from "@/components/marketing/running"
import { SiteSection } from "@/components/marketing/site-section"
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
        <Container size="xl" className="flex flex-col gap-24 pb-24 pt-10 lg:gap-32 lg:pt-14">
          <div className="grid gap-14 lg:grid-cols-[minmax(0,5fr)_minmax(0,7fr)] xl:grid-cols-[26rem_minmax(0,1fr)] xl:gap-16">
            <div>
              <h1 className="text-4xl font-semibold leading-[1.1] tracking-tight xl:text-5xl xl:leading-[1.08]">
                Ask your documents. See the line it came from.
              </h1>
              <p className="mt-6 max-w-[38rem] text-lg text-muted-foreground">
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
            <Specimen />
          </div>

          <HowItWorks />
          <Features />
          <Running />

          <SiteSection
            title="Bring one document and one question."
            description="You get your own workspace. You can invite your team later."
          >
            <Button asChild size="lg" className="self-start">
              <Link href="/register">Create a workspace</Link>
            </Button>
          </SiteSection>
        </Container>
      </main>
      <Footer />
    </>
  )
}
