/** The field for a question. Enter sends, Shift+Enter adds a line. */

"use client"

import type { FormEvent, KeyboardEvent } from "react"

import { Button, Icon, Textarea } from "@cortex/ui"

import { MAX_QUESTION_CHARS } from "@/hooks/chat/useStartConversation"

export interface MessageInputProps {
  value: string
  onChange: (value: string) => void
  onSubmit: (value: string) => void
  /** An answer is being written. */
  disabled?: boolean
}

export function MessageInput({ value, onChange, onSubmit, disabled = false }: MessageInputProps) {
  const question = value.trim()
  const excess = question.length - MAX_QUESTION_CHARS
  const canSend = !disabled && question.length > 0 && excess <= 0

  function send(e: FormEvent | KeyboardEvent) {
    e.preventDefault()
    if (canSend) onSubmit(question)
  }

  return (
    <form onSubmit={send} aria-label="Ask a question">
      <div className="flex items-end gap-2 rounded-[1.75rem] border border-input bg-card p-2 pl-5 shadow-soft transition-colors focus-within:border-ring focus-within:ring-1 focus-within:ring-ring">
        <Textarea
          aria-label="Your question"
          aria-invalid={excess > 0 || undefined}
          aria-describedby={excess > 0 ? "message-too-long" : undefined}
          value={value}
          onChange={(e) => onChange(e.currentTarget.value)}
          onKeyDown={(e) => {
            if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing) send(e)
          }}
          placeholder={disabled ? "Cortex is answering…" : "Ask about your documents"}
          // Not `disabled`, which would take the focus away after every question.
          readOnly={disabled}
          // The first question opens a new page, with a new field.
          autoFocus={disabled}
          minRows={1}
          maxRows={8}
          autoResize
          className="min-h-9 flex-1 resize-none border-0 bg-transparent px-0 py-1.5 text-base focus-within:ring-0"
        />
        <Button type="submit" size="icon" disabled={!canSend} aria-label="Send question">
          <Icon name="ArrowUp" tone="current" />
        </Button>
      </div>
      {excess > 0 ? (
        <p id="message-too-long" role="alert" className="mt-1.5 text-xs text-destructive">
          Your question is {excess.toLocaleString()} characters too long. The limit is{" "}
          {MAX_QUESTION_CHARS.toLocaleString()}.
        </p>
      ) : null}
      <p className="mt-2 hidden pl-5 text-xs text-faint sm:block">
        Enter sends, Shift+Enter adds a line
      </p>
    </form>
  )
}
