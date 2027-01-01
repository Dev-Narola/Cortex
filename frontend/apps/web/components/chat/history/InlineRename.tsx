/** Changes the title of a conversation in its row. Enter saves, Escape leaves it as it was. */

import { type FormEvent, useEffect, useRef, useState } from "react"

import { Button, Icon, Input } from "@cortex/ui"

export interface InlineRenameProps {
  initialTitle: string
  isSaving: boolean
  onSubmit: (title: string) => void
  onCancel: () => void
}

export function InlineRename({ initialTitle, isSaving, onSubmit, onCancel }: InlineRenameProps) {
  const [value, setValue] = useState(initialTitle)
  const [isEmpty, setIsEmpty] = useState(false)
  const inputRef = useRef<HTMLInputElement>(null)

  useEffect(() => {
    inputRef.current?.focus()
    inputRef.current?.select()
  }, [])

  function submit(e: FormEvent) {
    e.preventDefault()
    if (isSaving) return
    const title = value.trim()
    setIsEmpty(!title)
    if (title) onSubmit(title)
  }

  return (
    <form onSubmit={submit} aria-label="Rename conversation" className="px-1 py-1">
      <div className="flex items-center gap-1">
        <Input
          ref={inputRef}
          size="sm"
          value={value}
          onChange={(e) => {
            setValue(e.currentTarget.value)
            setIsEmpty(false)
          }}
          onKeyDown={(e) => {
            if (e.key !== "Escape") return
            e.preventDefault()
            e.stopPropagation() // the drawer on a phone stays open
            onCancel()
          }}
          disabled={isSaving}
          aria-label="Conversation title"
          aria-invalid={isEmpty || undefined}
          aria-describedby={isEmpty ? "rename-error" : undefined}
          maxLength={512}
          className="flex-1 px-2"
        />
        <Button
          type="submit"
          variant="ghost"
          size="icon"
          disabled={isSaving}
          aria-label="Save rename"
          className="h-8 w-8"
        >
          <Icon name="Check" tone="current" />
        </Button>
        <Button
          variant="ghost"
          size="icon"
          type="button"
          disabled={isSaving}
          aria-label="Cancel rename"
          onClick={onCancel}
          className="h-8 w-8"
        >
          <Icon name="X" tone="current" />
        </Button>
      </div>
      {isEmpty ? (
        <p id="rename-error" role="alert" className="mt-1 px-1 text-xs text-destructive">
          Conversation name can't be empty.
        </p>
      ) : null}
      {isSaving ? <output className="mt-1 block px-1 text-xs text-faint">Saving…</output> : null}
    </form>
  )
}
