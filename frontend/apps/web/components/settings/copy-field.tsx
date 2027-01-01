/** A value to copy. If the browser refuses, the text gets selected, so Ctrl+C still works. */

"use client"

import { useRef, useState } from "react"

import { Button, Icon } from "@cortex/ui"

import { useClipboard } from "@/components/chat/useClipboard"

export function CopyField({
  label,
  value,
  "data-testid": testId,
}: { label: string; value: string; "data-testid"?: string }) {
  const text = useRef<HTMLElement>(null)
  const clipboard = useClipboard()
  const [failed, setFailed] = useState(false)
  const copied = clipboard.state === "success"

  async function copy() {
    const done = await clipboard.copy(value)
    setFailed(!done)
    if (!done && text.current) window.getSelection()?.selectAllChildren(text.current)
  }

  return (
    <fieldset aria-label={label} className="min-w-0">
      <div className="flex items-start gap-3 rounded-md border border-border bg-background-2 py-1.5 pl-3 pr-1.5">
        <code
          ref={text}
          data-testid={testId}
          className="min-w-0 flex-1 select-all whitespace-pre-wrap py-1.5 font-mono text-xs leading-5 text-foreground [overflow-wrap:anywhere]"
        >
          {value}
        </code>
        <Button variant="outline" size="sm" type="button" onClick={copy} className="min-w-24">
          <Icon name={copied ? "Check" : "Copy"} tone="current" />
          <span aria-live="polite">{copied ? "Copied" : "Copy"}</span>
        </Button>
      </div>
      {failed ? (
        <p role="alert" className="mt-1.5 text-sm text-destructive">
          The browser did not allow copying. The text is selected: press Ctrl+C or Cmd+C.
        </p>
      ) : null}
    </fieldset>
  )
}
