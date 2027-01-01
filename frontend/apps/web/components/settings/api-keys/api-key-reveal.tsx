/** Shows a new key once. On close the caller drops it, and the API never sends it again. */

"use client"

import {
  Button,
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@cortex/ui"

import type { ApiKeyCreated } from "@/services/api-keys"

import { CopyField } from "../copy-field"

export function ApiKeyReveal({
  created,
  onClose,
}: { created: ApiKeyCreated | null; onClose: () => void }) {
  if (!created) return null
  return (
    <Dialog open onOpenChange={(open) => !open && onClose()}>
      <DialogContent size="lg" data-testid="api-key-reveal-modal">
        <DialogHeader>
          <DialogTitle>Copy your key now</DialogTitle>
          <DialogDescription>
            This is the only time you can see the key{" "}
            <span className="font-medium text-foreground [overflow-wrap:anywhere]">
              {created.name}
            </span>
            . If you lose it, revoke it and create a new one.
          </DialogDescription>
        </DialogHeader>
        <div className="space-y-2">
          <CopyField label="API key" value={created.raw_key} data-testid="api-key-reveal-value" />
          <p className="text-sm text-muted-foreground">
            Whoever has the key can read and change the documents of this workspace. Keep it like a
            password.
          </p>
        </div>
        <DialogFooter>
          <Button onClick={onClose} data-testid="api-key-reveal-done">
            Done
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
