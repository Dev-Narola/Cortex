import { Section, type SectionProps, cn } from "@cortex/ui"

/** A `Section` in the sizes of the website. */
export function SiteSection({ title, description, className, ...props }: SectionProps) {
  return (
    <Section
      title={<span className="block text-2xl tracking-tight sm:text-[1.75rem]">{title}</span>}
      description={
        description ? <span className="block max-w-2xl text-base">{description}</span> : null
      }
      className={cn("scroll-mt-6 gap-8 pt-5", className)}
      {...props}
    />
  )
}
