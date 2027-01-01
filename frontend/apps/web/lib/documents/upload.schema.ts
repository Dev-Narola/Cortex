/**
 * Client copy of the backend's upload rules, so a user sees a bad file before it is sent.
 * The backend checks again. Keep the size equal to `MAX_DOCUMENT_SIZE_BYTES` there.
 */

import { z } from "zod"

/** The same list as in the backend's `ingestion/application/validators.py`. */
export const ALLOWED_EXTENSIONS = ["pdf", "docx", "txt", "md"] as const

export const MAX_FILE_SIZE_BYTES = 10 * 1024 * 1024

export const MAX_FILE_SIZE_LABEL = "10 MB"

export const fileSchema = z
  .custom<File>((v) => v instanceof File, {
    message: "Please choose a file to upload.",
  })
  .refine((file) => file.size > 0, {
    message: "That file is empty.",
  })
  .refine((file) => file.size <= MAX_FILE_SIZE_BYTES, {
    message: `File is too large. The limit is ${MAX_FILE_SIZE_LABEL}.`,
  })
  .refine(
    (file) => {
      const ext = file.name.split(".").pop()?.toLowerCase()
      return ext ? (ALLOWED_EXTENSIONS as readonly string[]).includes(ext) : false
    },
    {
      message: `Unsupported file type. Allowed: ${ALLOWED_EXTENSIONS.map((e) => `.${e}`).join(", ")}.`,
    },
  )

export const urlSchema = z
  .string({ message: "Please enter a URL." })
  .trim()
  .min(1, "Please enter a URL.")
  .url("That doesn't look like a valid URL.")
  .refine((raw) => /^https:/i.test(raw), { message: "URLs must use https://" })
