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
  [
    "Models",
    "Answers come from NVIDIA or OpenAI, chosen in the settings. The model that searches by meaning runs on the server itself.",
  ],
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
      <div className="grid items-start gap-5 lg:grid-cols-[minmax(0,1fr)_22rem]">
        <dl className="glass reveal grid gap-x-10 gap-y-7 rounded-2xl p-5 sm:grid-cols-2 sm:p-7">
          {FACTS.map(([name, text]) => (
            <div key={name}>
              <dt className="text-lg font-medium tracking-[-0.02em]">{name}</dt>
              <dd className="mt-1 text-muted-foreground">{text}</dd>
            </div>
          ))}
        </dl>
        <div className="reveal rounded-2xl bg-mark p-5 text-mark-foreground sm:p-7">
          <h3 className="text-2xl tracking-[-0.03em]">Know the limits</h3>
          <ul className="mt-5 flex flex-col gap-4 text-sm">
            {LIMITS.map(([limit, text]) => (
              <li key={limit}>
                <span className="font-semibold">{limit}</span> {text}
              </li>
            ))}
          </ul>
        </div>
      </div>
    </SiteSection>
  )
}
