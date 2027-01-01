/** Theme, query cache and toasts, for the whole app. The theme is outermost, because the tokens depend on its class. */

"use client"

import { ThemeProvider } from "next-themes"
import type { ReactNode } from "react"

import { ToastProvider, ToastViewport, Toaster } from "@cortex/ui"

import { QueryProvider } from "@/lib/query/provider"

export function Providers({ children }: { children: ReactNode }) {
  return (
    <ThemeProvider attribute="class" defaultTheme="system" enableSystem disableTransitionOnChange>
      <QueryProvider>
        <ToastProvider>
          {children}
          <Toaster />
          <ToastViewport />
        </ToastProvider>
      </QueryProvider>
    </ThemeProvider>
  )
}
