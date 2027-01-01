/** A labelled input, with its error directly below it and tied to it for screen readers. */

import type { ComponentProps, ReactNode } from "react"

import { Input, Label } from "@cortex/ui"

export interface FieldProps extends ComponentProps<typeof Input> {
  id: string
  label: string
  error?: string | undefined
  hint?: string
  /** Stands at the end of the label's line. */
  aside?: ReactNode
}

export function Field({ id, label, error, hint, aside, ...input }: FieldProps) {
  const describedBy = [error && `${id}-error`, hint && `${id}-hint`].filter(Boolean).join(" ")
  return (
    <div className="space-y-1.5">
      <div className="flex items-baseline justify-between gap-4">
        <Label htmlFor={id}>{label}</Label>
        {aside}
      </div>
      <Input
        id={id}
        state={error ? "error" : "default"}
        aria-describedby={describedBy || undefined}
        {...input}
      />
      {error ? (
        <p
          id={`${id}-error`}
          data-testid={`${id}-error`}
          role="alert"
          className="text-sm text-destructive"
        >
          {error}
        </p>
      ) : null}
      {hint ? (
        <p id={`${id}-hint`} className="text-xs text-muted-foreground">
          {hint}
        </p>
      ) : null}
    </div>
  )
}
