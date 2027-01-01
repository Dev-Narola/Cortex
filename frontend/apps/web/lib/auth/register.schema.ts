/** Register form schema. Upper, lower and digit are asked here only; the API checks the length. */

import { z } from "zod"

import { passwordError } from "./password"

const passwordSchema = z
  .string()
  .superRefine((value, ctx) => {
    const message = passwordError(value)
    if (message) ctx.addIssue({ code: z.ZodIssueCode.custom, message })
  })
  .refine((value) => /[a-z]/.test(value), "At least one lowercase letter")
  .refine((value) => /[A-Z]/.test(value), "At least one uppercase letter")
  .refine((value) => /[0-9]/.test(value), "At least one digit")

export const registerSchema = z
  .object({
    name: z.string().trim().min(1, "Name is required").max(100, "Name is too long"),
    email: z
      .string()
      .trim()
      .toLowerCase()
      .min(1, "Email is required")
      .email("Enter a valid email address"),
    password: passwordSchema,
    confirm_password: z.string().min(1, "Confirm your password"),
  })
  .refine((data) => data.password === data.confirm_password, {
    message: "Passwords don't match",
    path: ["confirm_password"],
  })

export type RegisterInput = z.infer<typeof registerSchema>
