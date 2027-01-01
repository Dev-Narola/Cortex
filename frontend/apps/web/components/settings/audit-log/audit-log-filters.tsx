/** The filters of the audit log. A change goes to the API at once. */

"use client"

import { type ReactNode, useId } from "react"

import {
  Button,
  Input,
  Label,
  Select,
  SelectContent,
  SelectGroup,
  SelectItem,
  SelectLabel,
  SelectTrigger,
  SelectValue,
} from "@cortex/ui"

import { AUDIT_ACTIONS, AUDIT_RESOURCES } from "@/services/audit"

export interface AuditLogFiltersValue {
  action?: string | undefined
  resource_type?: string | undefined
  start_date?: string | undefined
  end_date?: string | undefined
}

// Radix does not allow an empty value.
const ALL = "__all__"

export function AuditLogFilters({
  value,
  onChange,
}: { value: AuditLogFiltersValue; onChange: (next: AuditLogFiltersValue) => void }) {
  return (
    <search
      data-testid="audit-log-filters"
      aria-label="Audit log filters"
      className="grid grid-cols-2 items-end gap-3 sm:flex sm:flex-wrap"
    >
      <Filter label="What happened" className="col-span-2 sm:w-52">
        {(id) => (
          <Select
            value={value.action ?? ALL}
            onValueChange={(v) => onChange({ ...value, action: v === ALL ? undefined : v })}
          >
            <SelectTrigger id={id} data-testid="audit-log-filter-action">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value={ALL}>Everything</SelectItem>
              {Object.entries(AUDIT_ACTIONS).map(([group, actions]) => (
                <SelectGroup key={group}>
                  <SelectLabel>{group}</SelectLabel>
                  {Object.entries(actions).map(([action, label]) => (
                    <SelectItem key={action} value={action}>
                      {label}
                    </SelectItem>
                  ))}
                </SelectGroup>
              ))}
            </SelectContent>
          </Select>
        )}
      </Filter>

      <Filter label="To what" className="col-span-2 sm:w-40">
        {(id) => (
          <Select
            value={value.resource_type ?? ALL}
            onValueChange={(v) => onChange({ ...value, resource_type: v === ALL ? undefined : v })}
          >
            <SelectTrigger id={id} data-testid="audit-log-filter-resource">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value={ALL}>Anything</SelectItem>
              {Object.entries(AUDIT_RESOURCES).map(([type, label]) => (
                <SelectItem key={type} value={type}>
                  {label}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        )}
      </Filter>

      <Filter label="From" className="sm:w-40">
        {(id) => (
          <Input
            id={id}
            type="date"
            value={value.start_date ?? ""}
            onChange={(e) => onChange({ ...value, start_date: e.target.value || undefined })}
            data-testid="audit-log-filter-from"
          />
        )}
      </Filter>

      <Filter label="To" className="sm:w-40">
        {(id) => (
          <Input
            id={id}
            type="date"
            value={value.end_date ?? ""}
            onChange={(e) => onChange({ ...value, end_date: e.target.value || undefined })}
            data-testid="audit-log-filter-to"
          />
        )}
      </Filter>

      {Object.values(value).some((v) => v !== undefined) ? (
        <Button
          variant="ghost"
          onClick={() => onChange({})}
          className="col-span-2"
          data-testid="audit-log-filter-clear"
        >
          Clear filters
        </Button>
      ) : null}
    </search>
  )
}

function Filter({
  label,
  className,
  children,
}: { label: string; className: string; children: (id: string) => ReactNode }) {
  const id = useId()
  return (
    <div className={className}>
      <Label htmlFor={id} className="mb-1.5 text-xs text-muted-foreground">
        {label}
      </Label>
      {children(id)}
    </div>
  )
}
