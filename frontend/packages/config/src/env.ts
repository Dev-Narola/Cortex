/** Public settings, checked when the app loads. Every name must start with NEXT_PUBLIC_. */

import { z } from "zod"

const publicSchema = z.object({
  NEXT_PUBLIC_API_URL: z.string().url().default("http://localhost:8000"),
  NEXT_PUBLIC_WS_URL: z.string().url().default("ws://localhost:8000"),
  NEXT_PUBLIC_APP_URL: z.string().url().default("http://localhost:3000"),
})

// Next.js replaces each `process.env.NEXT_PUBLIC_*` at build time, so list them one by one.
export const publicEnv = publicSchema.parse({
  NEXT_PUBLIC_API_URL: process.env.NEXT_PUBLIC_API_URL,
  NEXT_PUBLIC_WS_URL: process.env.NEXT_PUBLIC_WS_URL,
  NEXT_PUBLIC_APP_URL: process.env.NEXT_PUBLIC_APP_URL,
})
