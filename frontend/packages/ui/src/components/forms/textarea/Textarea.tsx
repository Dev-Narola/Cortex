/** Textarea: a field for several lines. With `autoResize` it grows with its content. */

"use client"

import { type TextareaHTMLAttributes, forwardRef, useLayoutEffect, useRef } from "react"

import { cn } from "../../../utils/cn"
import { type TextareaVariantProps, textareaVariants } from "./textarea.variants"

export interface TextareaProps
  extends Omit<TextareaHTMLAttributes<HTMLTextAreaElement>, "size">,
    TextareaVariantProps {
  /** Needs a controlled `value`. */
  autoResize?: boolean
  minRows?: number
  maxRows?: number
}

const Textarea = forwardRef<HTMLTextAreaElement, TextareaProps>(
  ({ className, state, resize, autoResize, minRows = 3, maxRows = 12, ...props }, ref) => {
    const innerRef = useRef<HTMLTextAreaElement | null>(null)

    // biome-ignore lint/correctness/useExhaustiveDependencies: a new value is the trigger
    useLayoutEffect(() => {
      const el = innerRef.current
      if (!autoResize || !el) return
      el.style.height = "auto"
      const max = (Number.parseFloat(getComputedStyle(el).lineHeight) || 20) * maxRows
      el.style.height = `${Math.min(el.scrollHeight, max)}px`
    }, [props.value, autoResize, maxRows])

    return (
      <div className={cn(textareaVariants({ state, resize }), className)}>
        <textarea
          ref={(node) => {
            innerRef.current = node
            if (typeof ref === "function") ref(node)
            else if (ref) ref.current = node
          }}
          aria-invalid={state === "error" || undefined}
          rows={minRows}
          className="w-full flex-1 resize-none border-0 bg-transparent p-0 outline-none placeholder:text-faint disabled:cursor-not-allowed"
          {...props}
        />
      </div>
    )
  },
)
Textarea.displayName = "Textarea"

export { Textarea }
