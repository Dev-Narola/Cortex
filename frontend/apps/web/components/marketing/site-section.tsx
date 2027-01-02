import { type ReactNode, useId } from "react"

/** A part of the website: a large title, and its cards below. */
export function SiteSection({
  id,
  title,
  description,
  children,
}: { id: string; title: string; description?: string; children: ReactNode }) {
  const titleId = useId()
  return (
    <section id={id} aria-labelledby={titleId} className="flex flex-col gap-8 sm:gap-10">
      <div>
        <h2 id={titleId} className="text-4xl leading-[1.05] tracking-[-0.045em] sm:text-5xl">
          {title}
        </h2>
        {description ? (
          <p className="mt-4 max-w-2xl text-pretty text-muted-foreground sm:text-lg">
            {description}
          </p>
        ) : null}
      </div>
      {children}
    </section>
  )
}
