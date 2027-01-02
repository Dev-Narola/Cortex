/** Picks one file, by dropping it or from the file dialog. The upload dialog validates it. */

"use client"

import { type ChangeEvent, type DragEvent, type ReactNode, useId, useRef, useState } from "react"

import { Button, Icon, Orb, cn } from "@cortex/ui"

import { ALLOWED_EXTENSIONS, MAX_FILE_SIZE_LABEL } from "@/lib/documents/upload.schema"

export interface FileUploadTabProps {
  file: File | null
  onChange: (file: File | null) => void
  disabled?: boolean
}

// 1,024-based like the limit, so a file at the limit reads "10.0 MB".
function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`
}

export function FileUploadTab({ file, onChange, disabled }: FileUploadTabProps): ReactNode {
  const inputId = useId()
  const inputRef = useRef<HTMLInputElement>(null)
  const [isDragging, setIsDragging] = useState(false)

  function handleInputChange(e: ChangeEvent<HTMLInputElement>) {
    onChange(e.currentTarget.files?.[0] ?? null)
  }

  function handleDrop(e: DragEvent<HTMLLabelElement>) {
    e.preventDefault()
    setIsDragging(false)
    if (disabled) return
    const dropped = e.dataTransfer.files?.[0]
    if (dropped) onChange(dropped)
  }

  return (
    <div className="space-y-4">
      <label
        htmlFor={inputId}
        onDragOver={(e) => {
          e.preventDefault()
          if (!disabled) setIsDragging(true)
        }}
        onDragLeave={() => setIsDragging(false)}
        onDrop={handleDrop}
        className={cn(
          "relative flex cursor-pointer flex-col items-center rounded-xl border border-dashed border-input px-5 py-8 text-center transition-colors",
          "focus-within:ring-2 focus-within:ring-ring",
          isDragging ? "border-brand bg-brand-soft" : "hover:bg-muted",
          disabled && "pointer-events-none opacity-60",
        )}
      >
        <Orb
          tone={isDragging ? "orange" : "green"}
          className={cn("mb-4 w-14", isDragging ? "animate-breathe" : "animate-float")}
        />
        <span className="block text-base font-medium text-foreground">
          Drop a file here, or <span className="text-brand-ink underline">choose one</span>
        </span>
        <span className="mt-1 block text-sm text-muted-foreground">
          PDF, Word (.docx), Markdown or text, up to {MAX_FILE_SIZE_LABEL}
        </span>
        <input
          ref={inputRef}
          id={inputId}
          type="file"
          accept={ALLOWED_EXTENSIONS.map((e) => `.${e}`).join(",")}
          onChange={handleInputChange}
          disabled={disabled}
          className="sr-only"
        />
      </label>

      {file ? (
        <div className="flex items-center justify-between gap-3 rounded-full bg-muted py-1 pr-1 pl-4">
          <p className="min-w-0 truncate text-sm font-medium" title={file.name}>
            {file.name}
          </p>
          <span className="tabular ml-auto shrink-0 text-xs text-muted-foreground">
            {formatBytes(file.size)}
          </span>
          <Button
            variant="ghost"
            size="icon"
            onClick={() => {
              onChange(null)
              if (inputRef.current) inputRef.current.value = ""
            }}
            disabled={disabled}
            aria-label="Remove selected file"
          >
            <Icon name="X" />
          </Button>
        </div>
      ) : null}
    </div>
  )
}
