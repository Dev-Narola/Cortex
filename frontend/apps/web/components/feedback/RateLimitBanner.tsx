/** Says that the server asked us to slow down, and for how long. Shared by every signed-in page. */

"use client"

import { type ReactNode, useEffect, useState } from "react"

import { Button, Icon, cn } from "@cortex/ui"

import { dismissRateLimit, useRateLimitStore } from "@/hooks/system/rateLimitStore"

export interface RateLimitBannerProps {
  className?: string
}

export function RateLimitBanner({ className }: RateLimitBannerProps): ReactNode {
  const { message, until } = useRateLimitStore()
  const [secondsLeft, setSecondsLeft] = useState<number | null>(null)

  // Counts down, and closes the banner when the time is over.
  useEffect(() => {
    if (until === null) {
      setSecondsLeft(null)
      return
    }
    const untilMs = until
    function tick() {
      const left = Math.max(0, Math.ceil((untilMs - Date.now()) / 1000))
      setSecondsLeft(left)
      if (left <= 0) dismissRateLimit()
    }
    tick()
    const id = setInterval(tick, 1000)
    return () => clearInterval(id)
  }, [until])

  if (!message) return null

  return (
    <div
      role="alert"
      aria-live="assertive"
      data-rate-limit-banner
      className={cn(
        "mx-4 mb-2 flex animate-rise-in items-center gap-3 rounded-full border border-error bg-card py-1.5 pr-1.5 pl-4 text-sm sm:mx-6",
        className,
      )}
    >
      <Icon name="CircleAlert" className="h-4 w-4 shrink-0 text-destructive" aria-hidden />
      <div className="flex flex-1 flex-col">
        <span className="font-medium">{message}</span>
        {secondsLeft !== null && secondsLeft > 0 ? (
          <span className="text-xs text-muted-foreground">Try again in {secondsLeft}s</span>
        ) : null}
      </div>
      <Button
        type="button"
        variant="ghost"
        size="icon"
        onClick={dismissRateLimit}
        aria-label="Dismiss rate-limit banner"
        className="h-7 w-7"
      >
        <Icon name="X" className="h-3.5 w-3.5" />
      </Button>
    </div>
  )
}
