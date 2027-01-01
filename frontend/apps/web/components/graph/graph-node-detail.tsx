/** The selected entity: name, type, description, and its relations as sentences. */

"use client"

import { type ReactNode, useEffect, useRef } from "react"

import { Button, ErrorState, Icon, Skeleton } from "@cortex/ui"

import { toFrontendError } from "@/lib/http/errors"
import type { KGEntity, KGRelationship } from "@/types/kg"

import { TypeDot } from "./graph-legend"
import { relationWords } from "./relation-words"

export interface GraphNodeDetailProps {
  /** Null while it loads, and when it failed to load. */
  entity: KGEntity | null
  /** Why the entity did not load. */
  error?: unknown
  onRetry?: () => void
  relations: KGRelationship[]
  relationsLoading?: boolean
  relationsError?: boolean
  onRetryRelations?: () => void
  /** Names of the entities at the other end of the relations. */
  nameById: ReadonlyMap<string, string>
  /** Puts a connected entity in the middle. */
  onSelect: (id: string) => void
  onClose: () => void
}

export function GraphNodeDetail({
  entity,
  error,
  onRetry,
  relations,
  relationsLoading,
  relationsError,
  onRetryRelations,
  nameById,
  onSelect,
  onClose,
}: GraphNodeDetailProps): ReactNode {
  const closeButton = useRef<HTMLButtonElement>(null)
  useEffect(() => closeButton.current?.focus(), [])

  useEffect(() => {
    function onKey(e: KeyboardEvent) {
      // The search field uses Escape itself, to clear its text.
      if (e.key === "Escape" && !e.defaultPrevented) onClose()
    }
    window.addEventListener("keydown", onKey)
    return () => window.removeEventListener("keydown", onKey)
  }, [onClose])

  return (
    <aside
      aria-label="Selected entity"
      data-testid="graph-node-detail"
      className="max-h-[55%] shrink-0 overflow-y-auto border-t border-foreground bg-background px-4 py-4 sm:px-6 lg:max-h-none lg:w-80 lg:border-l lg:border-t-0 lg:border-border"
    >
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0 flex-1">
          {entity ? (
            <>
              <h2
                className="break-words text-lg font-semibold leading-snug"
                data-testid="graph-node-detail-name"
              >
                {entity.name}
              </h2>
              <p className="mt-1 flex items-center gap-2 text-sm text-muted-foreground">
                <TypeDot type={entity.entity_type} />
                <span className="first-letter:uppercase" data-testid="graph-node-detail-type">
                  {entity.entity_type}
                </span>
              </p>
            </>
          ) : error ? null : (
            <output className="block space-y-3 pt-1" aria-live="polite">
              <span className="sr-only">Loading entity…</span>
              <Skeleton size="h-5 w-40" />
              <Skeleton size="h-3 w-24" />
            </output>
          )}
        </div>
        <Button
          ref={closeButton}
          variant="ghost"
          size="icon"
          onClick={onClose}
          aria-label="Close node detail"
          className="-mr-2 -mt-1 shrink-0"
        >
          <Icon name="X" tone="current" />
        </Button>
      </div>

      {!entity && error ? (
        <ErrorState
          title="Couldn't load this entity"
          description={toFrontendError(error).message}
          onRetry={onRetry}
        />
      ) : null}

      {entity?.description ? (
        <p className="mt-3 text-sm" data-testid="graph-node-detail-description">
          {entity.description}
        </p>
      ) : null}

      {entity ? (
        <div className="mt-6 border-t border-foreground pt-3 text-sm">
          <h3 className="text-[0.9375rem] font-semibold">Relations</h3>
          {relationsError ? (
            <div role="alert" className="mt-2 flex items-center justify-between gap-3">
              <p className="text-muted-foreground">Couldn&apos;t load the relations.</p>
              <Button variant="outline" size="sm" onClick={onRetryRelations}>
                Retry
              </Button>
            </div>
          ) : relationsLoading ? (
            <output className="mt-3 block space-y-3" aria-live="polite">
              <span className="sr-only">Loading relations…</span>
              <Skeleton size="h-4 w-full" />
              <Skeleton size="h-4 w-5/6" />
              <Skeleton size="h-4 w-11/12" />
            </output>
          ) : relations.length === 0 ? (
            <p className="mt-2 text-muted-foreground">It is not connected to another entity.</p>
          ) : (
            <ul className="mt-1 divide-y divide-divider">
              {relations.map((relation) => (
                <Relation
                  key={relation.id}
                  relation={relation}
                  entity={entity}
                  nameById={nameById}
                  onSelect={onSelect}
                />
              ))}
            </ul>
          )}
        </div>
      ) : null}
    </aside>
  )
}

/** "Line 3 uses Gripper G4". The name of the other entity leads to it. */
function Relation({
  relation,
  entity,
  nameById,
  onSelect,
}: {
  relation: KGRelationship
  entity: KGEntity
  nameById: ReadonlyMap<string, string>
  onSelect: (id: string) => void
}): ReactNode {
  const outgoing = relation.source_entity_id === entity.id
  const otherId = outgoing ? relation.target_entity_id : relation.source_entity_id
  const verb = relationWords(relation.relationship_type)
  const other = (
    <button
      type="button"
      onClick={() => onSelect(otherId)}
      className="cursor-pointer break-words rounded-sm text-left font-medium text-brand-ink underline-offset-4 hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
    >
      {nameById.get(otherId) ?? "Unnamed entity"}
    </button>
  )

  return (
    <li
      className="flex items-baseline justify-between gap-4 py-2.5"
      data-testid={`graph-relation-${relation.id}`}
    >
      <p className="min-w-0 break-words">
        {outgoing ? (
          <>
            {entity.name} {verb} {other}
          </>
        ) : (
          <>
            {other} {verb} {entity.name}
          </>
        )}
      </p>
      <span
        className="tabular shrink-0 text-xs text-muted-foreground"
        title="How sure the model was of this relation"
      >
        {Math.round(relation.confidence * 100)}%
      </span>
    </li>
  )
}
