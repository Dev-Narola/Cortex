import { SiteSection } from "./site-section"

const FACTS = [
  [
    "Workspaces",
    "Each team has its own. Every query is limited to the workspace of the person or the key that asks.",
  ],
  [
    "Roles",
    "Viewer, member, admin and owner. A chat can be opened only by the person who started it.",
  ],
  [
    "Audit log",
    "Sign-ins, documents, users, roles and keys, with the person and the time. The database refuses to change or delete an entry.",
  ],
  [
    "API keys",
    "Read only, or read and write. A key is shown once, and an admin can revoke it at any time.",
  ],
  [
    "Rate limits",
    "By default 600 requests a minute for a workspace, 120 for a key, and 20 chat messages for a person.",
  ],
  [
    "Runs on",
    "One small server with Docker Compose: the API, a worker, PostgreSQL with pgvector, and Redis. Files are kept in S3 or a compatible store.",
  ],
  ["Models", "NVIDIA or OpenAI, chosen in the settings of the server."],
] as const

const LIMITS = [
  ["No OCR.", "A scanned page has no text, so Cortex cannot read it."],
  ["No page numbers.", "A source shows the passage, not the page it stands on."],
  ["Your text leaves the server.", "Passages and questions go to the model provider you chose."],
  ["One server.", "There is no second copy, so an update is a short outage."],
  ["No single sign-on and no e-mail.", "An admin copies invite links by hand."],
  ["No published score for answers yet.", "Read the passage before you rely on one."],
] as const

export function Running() {
  return (
    <SiteSection id="running" title="For the person who runs it">
      <div className="grid gap-12 xl:grid-cols-[minmax(0,1fr)_18rem] xl:gap-16">
        <dl className="divide-y divide-divider border-y border-divider">
          {FACTS.map(([name, text]) => (
            <div key={name} className="py-4 sm:grid sm:grid-cols-[10rem_minmax(0,1fr)] sm:gap-6">
              <dt className="text-base font-semibold">{name}</dt>
              <dd className="max-w-[70ch] text-base text-muted-foreground">{text}</dd>
            </div>
          ))}
        </dl>
        <div>
          <h3 className="text-base font-semibold">Know the limits</h3>
          <ul className="mt-3 flex flex-col gap-4 text-sm text-muted-foreground">
            {LIMITS.map(([limit, text]) => (
              <li key={limit}>
                <span className="font-medium text-foreground">{limit}</span> {text}
              </li>
            ))}
          </ul>
        </div>
      </div>
    </SiteSection>
  )
}
