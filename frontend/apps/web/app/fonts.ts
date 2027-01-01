/**
 * One type family in three voices: sans for Cortex itself, serif for words quoted from a
 * document, mono for ids, keys and code. Served from our own domain by `next/font`.
 */

import { IBM_Plex_Mono, IBM_Plex_Sans, IBM_Plex_Serif } from "next/font/google"

export const sansFont = IBM_Plex_Sans({
  subsets: ["latin", "latin-ext"],
  variable: "--font-plex-sans",
  display: "swap",
})

export const serifFont = IBM_Plex_Serif({
  subsets: ["latin", "latin-ext"],
  weight: "400",
  style: ["normal", "italic"],
  variable: "--font-plex-serif",
  display: "swap",
})

export const monoFont = IBM_Plex_Mono({
  subsets: ["latin", "latin-ext"],
  weight: ["400", "500"],
  variable: "--font-plex-mono",
  display: "swap",
})
