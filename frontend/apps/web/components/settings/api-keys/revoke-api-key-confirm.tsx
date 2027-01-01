/** Asks before a key is revoked, because that cannot be undone. */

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

import { useRevokeApiKey } from "@/hooks/api-keys"
import { toFrontendError } from "@/lib/http/errors"
import type { ApiKey } from "@/services/api-keys"

export function RevokeApiKeyConfirm({ apiKey, onClose }: { apiKey: ApiKey; onClose: () => void }) {
  const revoke = useRevokeApiKey()
  return (
    <Dialog open onOpenChange={(open) => !open && !revoke.isPending && onClose()}>
      <DialogContent data-testid="revoke-api-key-confirm">
        <DialogHeader>
          <DialogTitle>Revoke this key?</DialogTitle>
          <DialogDescription>
            Every program that uses{" "}
            <span className="font-medium text-foreground [overflow-wrap:anywhere]">
              {apiKey.name}
            </span>{" "}
            loses access at once. You can't undo this.
          </DialogDescription>
        </DialogHeader>
        {revoke.isError ? (
          <p role="alert" className="text-sm text-destructive">
            {toFrontendError(revoke.error).message}
          </p>
        ) : null}
        <DialogFooter className="gap-2 sm:gap-0">
          <Button
            variant="ghost"
            onClick={onClose}
            disabled={revoke.isPending}
            data-testid="revoke-api-key-cancel"
          >
            Cancel
          </Button>
          <Button
            variant="destructive"
            onClick={() => revoke.mutate(apiKey.id, { onSuccess: onClose })}
            loading={revoke.isPending}
            data-testid="revoke-api-key-confirm-button"
          >
            {revoke.isPending ? "Revoking…" : "Revoke"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
