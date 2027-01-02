/** Section: a pane of glass with a title and its content. */

import { type HTMLAttributes, type ReactNode, useId } from "react"

import { cn } from "../../utils/cn"

export interface SectionProps extends Omit<HTMLAttributes<HTMLElement>, "title"> {
  title?: ReactNode
  description?: ReactNode
  actions?: ReactNode
  /** Tag the section with an `aria-labelledby` pointing to the title. */
  labelledBy?: string
}

const Section = ({
  className,
  title,
  description,
  actions,
  labelledBy,
  children,
  ...props
}: SectionProps) => {
  const id = useId()
  const generatedId = labelledBy ?? (title ? id : undefined)
  return (
    <section
      className={cn("glass flex min-w-0 flex-col gap-4 rounded-2xl p-5 sm:p-6", className)}
      aria-labelledby={generatedId}
      {...props}
    >
      {title || description || actions ? (
        <div className="flex flex-col gap-1 sm:flex-row sm:items-start sm:justify-between sm:gap-4">
          <div className="min-w-0 flex-1 space-y-1">
            {title ? (
              <h2
                id={generatedId}
                className="text-lg font-medium leading-tight tracking-[-0.02em] text-foreground"
              >
                {title}
              </h2>
            ) : null}
            {description ? <p className="text-sm text-muted-foreground">{description}</p> : null}
          </div>
          {actions ? <div className="flex flex-wrap items-center gap-2">{actions}</div> : null}
        </div>
      ) : null}
      {children}
    </section>
  )
}
Section.displayName = "Section"

export { Section }
