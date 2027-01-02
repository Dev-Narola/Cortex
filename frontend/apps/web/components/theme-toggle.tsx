/** Light, dark or system. The choice is applied before the first paint, so nothing flashes. */

"use client"

import { Monitor, Moon, Sun } from "lucide-react"
import { useTheme } from "next-themes"
import { useEffect, useState } from "react"

import {
  Button,
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuLabel,
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
  DropdownMenuTrigger,
} from "@cortex/ui"

const OPTIONS = [
  { value: "light", label: "Light", icon: Sun },
  { value: "dark", label: "Dark", icon: Moon },
  { value: "system", label: "System", icon: Monitor },
] as const

type ThemeChoice = (typeof OPTIONS)[number]["value"]

/** Cross-fades the page where the browser can, unless the person wants less motion. */
function fade(change: () => void) {
  const wantsLess = window.matchMedia("(prefers-reduced-motion: reduce)").matches
  if (wantsLess || !document.startViewTransition) change()
  else document.startViewTransition(change)
}

export function ThemeToggle() {
  const { theme, resolvedTheme, setTheme } = useTheme()
  // The stored theme is only known on the client; render a neutral icon until mounted.
  const [mounted, setMounted] = useState(false)
  useEffect(() => setMounted(true), [])

  const current = (mounted ? theme : undefined) as ThemeChoice | undefined
  const TriggerIcon = !mounted ? Sun : resolvedTheme === "dark" ? Moon : Sun

  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button
          variant="ghost"
          size="icon"
          className="glass"
          aria-label={`Theme: ${current ? OPTIONS.find((o) => o.value === current)?.label : "loading"}`}
        >
          <TriggerIcon className="h-4 w-4" />
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="w-40">
        <DropdownMenuLabel className="text-xs font-medium text-muted-foreground">
          Appearance
        </DropdownMenuLabel>
        <DropdownMenuRadioGroup
          value={current ?? ""}
          onValueChange={(v) => fade(() => setTheme(v))}
        >
          {OPTIONS.map(({ value, label, icon: ItemIcon }) => (
            <DropdownMenuRadioItem key={value} value={value} className="gap-2">
              <ItemIcon className="h-4 w-4 text-muted-foreground" aria-hidden />
              {label}
            </DropdownMenuRadioItem>
          ))}
        </DropdownMenuRadioGroup>
      </DropdownMenuContent>
    </DropdownMenu>
  )
}
