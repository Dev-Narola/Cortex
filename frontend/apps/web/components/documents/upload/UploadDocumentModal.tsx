/** The upload dialog: a file, or the address of a web page or file for the server to fetch. */

"use client"

import { type ReactNode, useEffect, useState } from "react"

import {
  Button,
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  Tabs,
  TabsContent,
  TabsList,
  TabsTrigger,
  toast,
} from "@cortex/ui"

import { useImportDocumentUrl, useUploadDocument } from "@/hooks/documents"
import { fileSchema, urlSchema } from "@/lib/documents/upload.schema"
import { toFrontendError } from "@/lib/http/errors"

import { FileUploadTab } from "./FileUploadTab"
import { UrlUploadTab } from "./UrlUploadTab"

export interface UploadDocumentModalProps {
  open: boolean
  onOpenChange: (open: boolean) => void
  /** Fired after a successful upload. */
  onUploaded?: (id: string) => void
}

type Tab = "file" | "url"

export function UploadDocumentModal({
  open,
  onOpenChange,
  onUploaded,
}: UploadDocumentModalProps): ReactNode {
  const [tab, setTab] = useState<Tab>("file")
  const [file, setFile] = useState<File | null>(null)
  const [url, setUrl] = useState("")
  const [fileError, setFileError] = useState<string | null>(null)
  const [urlError, setUrlError] = useState<string | null>(null)
  const [abortController, setAbortController] = useState<AbortController | null>(null)

  const upload = useUploadDocument()
  const importUrl = useImportDocumentUrl()
  const isUploading = upload.isPending || importUrl.isPending

  // Start empty the next time it opens.
  useEffect(() => {
    if (!open) {
      setFile(null)
      setUrl("")
      setFileError(null)
      setUrlError(null)
      setTab("file")
    }
  }, [open])

  function onAccepted(id: string) {
    toast({
      title: "Uploaded",
      description: "Your document is queued for processing.",
      variant: "success",
    })
    onUploaded?.(id)
    onOpenChange(false)
  }

  async function uploadFile() {
    const result = fileSchema.safeParse(file)
    if (!result.success) {
      setFileError(result.error.issues[0]?.message ?? "Invalid file.")
      return
    }
    setFileError(null)
    const controller = new AbortController()
    setAbortController(controller)
    try {
      const accepted = await upload.mutateAsync({
        file: result.data,
        signal: controller.signal,
      })
      onAccepted(accepted.id)
    } catch (err) {
      if (controller.signal.aborted) toast({ title: "Upload cancelled" })
      else setFileError(toFrontendError(err).message)
    } finally {
      setAbortController(null)
    }
  }

  async function uploadUrl() {
    const result = urlSchema.safeParse(url)
    if (!result.success) {
      setUrlError(result.error.issues[0]?.message ?? "Invalid address.")
      return
    }
    setUrlError(null)
    const controller = new AbortController()
    setAbortController(controller)
    try {
      const accepted = await importUrl.mutateAsync({
        url: result.data,
        signal: controller.signal,
      })
      onAccepted(accepted.id)
    } catch (err) {
      // The server fetches the page: unreachable, too large, blocked
      // (private addresses) and unsupported types come back as 4xx.
      if (!controller.signal.aborted) setUrlError(toFrontendError(err).message)
    } finally {
      setAbortController(null)
    }
  }

  return (
    <Dialog
      open={open}
      onOpenChange={(next) => {
        if (!isUploading) onOpenChange(next)
      }}
    >
      <DialogContent size="lg">
        <DialogHeader>
          <DialogTitle>Upload document</DialogTitle>
          <DialogDescription>
            It appears in the list at once. Cortex answers from it when it is indexed.
          </DialogDescription>
        </DialogHeader>

        <Tabs value={tab} onValueChange={(v) => setTab(v as Tab)}>
          <TabsList>
            <TabsTrigger value="file" disabled={isUploading}>
              File
            </TabsTrigger>
            <TabsTrigger value="url" disabled={isUploading}>
              Web address
            </TabsTrigger>
          </TabsList>
          <TabsContent value="file">
            <FileUploadTab
              file={file}
              onChange={(f) => {
                setFile(f)
                setFileError(null)
              }}
              disabled={isUploading}
            />
            {fileError ? (
              <p role="alert" className="mt-3 text-sm text-destructive">
                {fileError}
              </p>
            ) : null}
          </TabsContent>
          <TabsContent value="url">
            <UrlUploadTab
              value={url}
              onChange={(v) => {
                setUrl(v)
                setUrlError(null)
              }}
              error={urlError}
              disabled={isUploading}
            />
          </TabsContent>
        </Tabs>

        <DialogFooter>
          {/* During an upload this stops the request; the dialog stays open. */}
          <Button
            variant="ghost"
            onClick={() => (isUploading ? abortController?.abort() : onOpenChange(false))}
          >
            Cancel
          </Button>
          <Button
            onClick={() => void (tab === "file" ? uploadFile() : uploadUrl())}
            disabled={isUploading || (tab === "file" ? !file : !url)}
          >
            {isUploading ? "Uploading…" : "Upload"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
