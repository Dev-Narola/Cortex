/** The workspace's agents: list, create, run and delete. */

"use client"

import Link from "next/link"
import { type FormEvent, useState } from "react"

import {
  Badge,
  Button,
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  EmptyState,
  ErrorState,
  Icon,
  Input,
  Label,
  PageHeader,
  Skeleton,
  Textarea,
  toast,
} from "@cortex/ui"

import { useAgents, useCreateAgent, useDeleteAgent, useExecuteAgent } from "@/hooks/agents"
import { useCurrentUserRole } from "@/hooks/auth/useCurrentUserRole"
import { toFrontendError } from "@/lib/http/errors"
import { formatRelative } from "@/lib/utils/format"
import type { Agent } from "@/services/agents"

// The same as NVIDIA_MODEL in Cortex/src/core/config.py.
const DEFAULT_MODEL = "qwen/qwen4-35b-a3b"

function CreateAgentDialog({
  open,
  onOpenChange,
}: { open: boolean; onOpenChange: (o: boolean) => void }) {
  const create = useCreateAgent()
  const [form, setForm] = useState({
    name: "",
    description: "",
    system_prompt: "",
    model: DEFAULT_MODEL,
  })
  const set = (k: keyof typeof form) => (e: { target: { value: string } }) =>
    setForm({ ...form, [k]: e.target.value })

  async function onSubmit(e: FormEvent) {
    e.preventDefault()
    try {
      await create.mutateAsync({
        name: form.name.trim(),
        description: form.description.trim(),
        system_prompt: form.system_prompt.trim(),
        model: form.model.trim(),
      })
      toast({ title: "Agent created", description: form.name.trim() })
      setForm({ name: "", description: "", system_prompt: "", model: DEFAULT_MODEL })
      onOpenChange(false)
    } catch (err) {
      toast({
        title: "Couldn't create the agent",
        description: toFrontendError(err).message,
        variant: "destructive",
      })
    }
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent size="lg">
        <DialogHeader>
          <DialogTitle>New agent</DialogTitle>
          <DialogDescription>
            An agent searches your documents, as often as it needs, and then writes an answer.
          </DialogDescription>
        </DialogHeader>
        <form onSubmit={onSubmit} className="space-y-4" id="create-agent-form">
          <div className="space-y-1.5">
            <Label htmlFor="agent-name">Name</Label>
            <Input
              id="agent-name"
              required
              maxLength={255}
              value={form.name}
              onChange={set("name")}
            />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="agent-description">What it does (optional)</Label>
            <Input
              id="agent-description"
              maxLength={2000}
              value={form.description}
              onChange={set("description")}
            />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="agent-prompt">Instructions</Label>
            <Textarea
              id="agent-prompt"
              required
              rows={5}
              value={form.system_prompt}
              onChange={set("system_prompt")}
              placeholder="You are a support analyst. Answer only from the documents, and name them."
            />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="agent-model">Model</Label>
            <Input
              id="agent-model"
              required
              maxLength={255}
              value={form.model}
              onChange={set("model")}
              className="font-mono"
            />
            <p className="text-xs text-muted-foreground">
              The model provider of this server must offer it.
            </p>
          </div>
        </form>
        <DialogFooter>
          <Button variant="ghost" onClick={() => onOpenChange(false)}>
            Cancel
          </Button>
          <Button type="submit" form="create-agent-form" disabled={create.isPending}>
            {create.isPending ? "Creating…" : "Create agent"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}

function RunAgentDialog({ agent, onClose }: { agent: Agent | null; onClose: () => void }) {
  const run = useExecuteAgent()
  const [message, setMessage] = useState("")

  function close() {
    run.reset()
    setMessage("")
    onClose()
  }

  return (
    <Dialog open={!!agent} onOpenChange={(o) => (o ? null : close())}>
      <DialogContent size="lg">
        <DialogHeader>
          <DialogTitle className="break-words pr-8 leading-snug">Run {agent?.name}</DialogTitle>
          <DialogDescription>
            The agent works until it has an answer, for one minute at most.
          </DialogDescription>
        </DialogHeader>
        <form
          id="run-agent-form"
          className="space-y-1.5"
          onSubmit={(e) => {
            e.preventDefault()
            if (agent && message.trim()) run.mutate({ id: agent.id, message: message.trim() })
          }}
        >
          <Label htmlFor="agent-message">Task</Label>
          <Textarea
            id="agent-message"
            required
            rows={3}
            maxLength={16384}
            value={message}
            onChange={(e) => setMessage(e.target.value)}
            placeholder="What should the agent do?"
            disabled={run.isPending}
          />
        </form>
        <div aria-live="polite">
          {run.isPending ? (
            <output className="block space-y-2.5 border-t border-foreground pt-4">
              <span className="sr-only">The agent is working…</span>
              <Skeleton size="h-4 w-3/4" />
              <Skeleton size="h-4 w-2/3" />
              <Skeleton size="h-4 w-1/2" />
            </output>
          ) : run.isError ? (
            <p className="text-sm text-error">{toFrontendError(run.error).message}</p>
          ) : run.data ? (
            <div className="space-y-3 border-t border-foreground pt-3">
              <h3 className="text-[0.9375rem] font-semibold">Answer</h3>
              <p className="max-h-72 overflow-y-auto whitespace-pre-wrap break-words text-base leading-relaxed">
                {run.data.result || "The agent finished without an answer."}
              </p>
              {run.data.status !== "completed" && run.data.stop_reason ? (
                <p className="text-sm text-muted-foreground">
                  The run ended early: {run.data.stop_reason.replaceAll("_", " ")}
                </p>
              ) : null}
              {agent ? (
                <Link
                  href={`/app/agents/${agent.id}/runs/${run.data.run_id}` as never}
                  className="inline-block rounded-sm text-sm font-medium text-brand-ink underline-offset-4 hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                >
                  See the steps of this run
                </Link>
              ) : null}
            </div>
          ) : null}
        </div>
        <DialogFooter>
          <Button variant="ghost" onClick={close}>
            Close
          </Button>
          <Button type="submit" form="run-agent-form" disabled={run.isPending || !message.trim()}>
            {run.isPending ? "Running…" : "Run"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}

function DeleteAgentDialog({ agent, onClose }: { agent: Agent | null; onClose: () => void }) {
  const del = useDeleteAgent()
  return (
    <Dialog open={!!agent} onOpenChange={(o) => (o ? null : onClose())}>
      <DialogContent size="sm">
        <DialogHeader>
          <DialogTitle className="break-words pr-8 leading-snug">Delete {agent?.name}?</DialogTitle>
          <DialogDescription>
            The agent is removed for everyone in this workspace. This cannot be undone.
          </DialogDescription>
        </DialogHeader>
        <DialogFooter>
          <Button variant="ghost" onClick={onClose}>
            Cancel
          </Button>
          <Button
            variant="destructive"
            disabled={del.isPending}
            onClick={async () => {
              if (!agent) return
              try {
                await del.mutateAsync(agent.id)
                onClose()
              } catch (err) {
                toast({
                  title: "Couldn't delete the agent",
                  description: toFrontendError(err).message,
                  variant: "destructive",
                })
              }
            }}
          >
            {del.isPending ? "Deleting…" : "Delete"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}

export function AgentsView() {
  const agents = useAgents()
  const canEdit = useCurrentUserRole() !== "viewer"
  const [creating, setCreating] = useState(false)
  const [running, setRunning] = useState<Agent | null>(null)
  const [deleting, setDeleting] = useState<Agent | null>(null)
  const items = agents.data?.items ?? []

  return (
    <div className="flex max-w-5xl flex-col gap-6">
      <PageHeader
        title="Agents"
        description="Give an agent instructions once, then run it on a task. It searches your documents in several steps."
        actions={
          canEdit ? (
            <Button onClick={() => setCreating(true)}>
              <Icon name="Plus" tone="current" />
              New agent
            </Button>
          ) : undefined
        }
      />

      {agents.isLoading ? (
        <output className="block divide-y divide-divider border-t border-foreground">
          <span className="sr-only">Loading agents…</span>
          {[0, 1, 2].map((i) => (
            <div key={i} className="space-y-3 py-5">
              <Skeleton size="h-4 w-48" />
              <Skeleton size="h-3 w-96" className="max-w-full" />
            </div>
          ))}
        </output>
      ) : agents.isLoadingError ? (
        <ErrorState
          title="Couldn't load the agents"
          description={toFrontendError(agents.error).message}
          onRetry={() => void agents.refetch()}
        />
      ) : items.length === 0 ? (
        <EmptyState
          icon="Bot"
          title="No agents yet"
          description={
            canEdit
              ? "Create an agent with instructions for a task that comes back, then run it on your documents."
              : "Members of this workspace can create agents. They will show up here."
          }
          {...(canEdit ? { actionLabel: "New agent", onAction: () => setCreating(true) } : {})}
        />
      ) : (
        <ul className="divide-y divide-divider border-t border-foreground">
          {items.map((a) => (
            <li
              key={a.id}
              className="flex flex-col gap-3 py-5 sm:flex-row sm:items-start sm:justify-between sm:gap-8"
            >
              <div className="min-w-0">
                <h2 className="flex flex-wrap items-center gap-2 text-base font-semibold">
                  <span className="min-w-0 break-words">{a.name}</span>
                  {/* Active is the normal state; only another one needs a word. */}
                  {a.status === "active" ? null : (
                    <Badge variant="secondary" className="capitalize">
                      {a.status}
                    </Badge>
                  )}
                </h2>
                <p className="mt-1 line-clamp-2 max-w-[70ch] break-words text-sm text-muted-foreground">
                  {a.description || a.system_prompt}
                </p>
                <p className="mt-2 flex flex-wrap gap-x-4 gap-y-1 text-xs text-muted-foreground">
                  <span className="break-all font-mono">{a.model}</span>
                  <span>Updated {formatRelative(a.updated_at)}</span>
                </p>
              </div>
              {canEdit ? (
                <div className="flex shrink-0 gap-1">
                  <Button
                    variant="outline"
                    size="sm"
                    onClick={() => setRunning(a)}
                    disabled={a.status !== "active"}
                  >
                    Run
                  </Button>
                  <Button
                    variant="ghost"
                    size="sm"
                    aria-label={`Delete ${a.name}`}
                    onClick={() => setDeleting(a)}
                  >
                    Delete
                  </Button>
                </div>
              ) : null}
            </li>
          ))}
        </ul>
      )}

      <CreateAgentDialog open={creating} onOpenChange={setCreating} />
      <RunAgentDialog agent={running} onClose={() => setRunning(null)} />
      <DeleteAgentDialog agent={deleting} onClose={() => setDeleting(null)} />
    </div>
  )
}
