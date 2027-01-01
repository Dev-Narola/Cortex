import { z } from "zod"

export const generateApiKeySchema = z.object({
  name: z
    .string()
    .trim()
    .min(1, { message: "Name is required" })
    // The API has the same limit.
    .max(255, { message: "Name must be 255 characters or fewer" }),
})

export type GenerateApiKeyFormValues = z.infer<typeof generateApiKeySchema>
