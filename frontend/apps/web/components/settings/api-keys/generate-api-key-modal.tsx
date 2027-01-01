/** Creates an API key: asks for a name, then shows the key once. */

"use client"

import { zodResolver } from "@hookform/resolvers/zod"
import { useEffect, useState } from "react"
import { useForm } from "react-hook-form"

import {
  Button,
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  toast,
} from "@cortex/ui"

import { Field } from "@/components/auth/Field"
import { useCreateApiKey } from "@/hooks/api-keys"
import { toFrontendError } from "@/lib/http/errors"
import type { ApiKeyCreated } from "@/services/api-keys"

import { ApiKeyReveal } from "./api-key-reveal"
import { type GenerateApiKeyFormValues, generateApiKeySchema } from "./generate-api-key-schema"

export interface GenerateApiKeyModalProps {
  open: boolean
  onOpenChange: (open: boolean) => void
}

export function GenerateApiKeyModal({ open, onOpenChange }: GenerateApiKeyModalProps) {
  const create = useCreateApiKey()
  const [created, setCreated] = useState<ApiKeyCreated | null>(null)
  const {
    register,
    handleSubmit,
    reset,
    setError,
    formState: { errors, isSubmitting },
  } = useForm<GenerateApiKeyFormValues>({
    resolver: zodResolver(generateApiKeySchema),
    defaultValues: { name: "" },
  })

  useEffect(() => {
    if (open) reset({ name: "" })
  }, [open, reset])

  async function onSubmit(values: GenerateApiKeyFormValues) {
    try {
      // A key without scopes could not do anything.
      const key = await create.mutateAsync({
        name: values.name,
        scopes: ["documents:read", "documents:write"],
      })
      onOpenChange(false)
      setCreated(key)
    } catch (err) {
      const fe = toFrontendError(err)
      if (fe.status === 422) {
        setError("name", { message: fe.message })
        return
      }
      toast({
        title: "Couldn't create the key",
        description: fe.message,
        variant: "destructive",
      })
    }
  }

  return (
    <>
      <Dialog open={open} onOpenChange={onOpenChange}>
        <DialogContent data-testid="generate-api-key-modal">
          <DialogHeader>
            <DialogTitle>Create an API key</DialogTitle>
            <DialogDescription>
              The key can read, add and delete documents. You see it once, right after you create
              it.
            </DialogDescription>
          </DialogHeader>
          <form
            onSubmit={handleSubmit(onSubmit)}
            className="space-y-5"
            noValidate
            data-testid="generate-api-key-form"
          >
            <Field
              id="api-key-name"
              label="Name"
              autoComplete="off"
              hint="Name the program that will use it, so that you know later what to revoke."
              data-testid="api-key-name-input"
              error={errors.name?.message}
              {...register("name")}
            />
            <DialogFooter className="gap-2 sm:gap-0">
              <Button
                type="button"
                variant="ghost"
                onClick={() => onOpenChange(false)}
                disabled={isSubmitting}
                data-testid="api-key-cancel"
              >
                Cancel
              </Button>
              <Button type="submit" loading={isSubmitting} data-testid="api-key-submit">
                {isSubmitting ? "Creating key…" : "Create key"}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>
      <ApiKeyReveal created={created} onClose={() => setCreated(null)} />
    </>
  )
}
