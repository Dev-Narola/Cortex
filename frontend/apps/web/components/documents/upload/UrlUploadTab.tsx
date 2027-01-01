/** The address field of the upload dialog. The server fetches the page or file. */

"use client"

import { type ReactNode, useId } from "react"

import { Input, Label } from "@cortex/ui"

export interface UrlUploadTabProps {
  value: string
  onChange: (value: string) => void
  error?: string | null
  disabled?: boolean
}

export function UrlUploadTab({ value, onChange, error, disabled }: UrlUploadTabProps): ReactNode {
  const id = useId()
  return (
    <div className="space-y-2">
      <Label htmlFor={id}>Address of the page or file</Label>
      <Input
        id={id}
        type="url"
        inputMode="url"
        autoComplete="off"
        placeholder="https://example.com/spec.pdf"
        value={value}
        onChange={(e) => onChange(e.currentTarget.value)}
        disabled={disabled}
        state={error ? "error" : "default"}
        aria-describedby={`${id}-hint ${id}-error`}
      />
      {error ? (
        <p id={`${id}-error`} role="alert" className="text-sm text-destructive">
          {error}
        </p>
      ) : null}
      <p id={`${id}-hint`} className="text-sm text-muted-foreground">
        A public https:// address of a web page, or of a PDF, Word, Markdown or text file.
      </p>
    </div>
  )
}
