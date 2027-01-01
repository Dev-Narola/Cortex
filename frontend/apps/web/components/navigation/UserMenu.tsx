/** The avatar menu: who is signed in, shortcuts, and log out. */

"use client"

import { useRouter } from "next/navigation"

import { Icon, type UserMenuItem, UserMenu as UserMenuPrimitive } from "@cortex/ui"

import { useAuthStore } from "@/lib/auth/store"

function displayName(email: string | null | undefined): string {
  if (!email) return "User"
  const local = email.split("@", 1)[0] ?? "User"
  return (
    local
      .split(/[._-]+/)
      .filter(Boolean)
      .map((p) => p.charAt(0).toUpperCase() + p.slice(1))
      .join(" ") || local
  )
}

export function UserMenu() {
  const router = useRouter()
  const user = useAuthStore((s) => s.user)
  const tenant = useAuthStore((s) => s.tenant)
  const logout = useAuthStore((s) => s.logout)

  const email = user?.email ?? undefined
  const name = displayName(email)
  const workspace = tenant?.name

  const items: UserMenuItem[] = [
    // The API refuses API keys to viewers.
    ...(user?.role === "viewer"
      ? []
      : [
          {
            iconLeft: <Icon name="KeyRound" className="h-4 w-4" />,
            onSelect: () => router.push("/app/settings/api-keys" as never),
            children: "API keys",
          },
        ]),
    {
      iconLeft: <Icon name="ChartColumn" className="h-4 w-4" />,
      onSelect: () => router.push("/app/settings/usage" as never),
      children: "Usage",
    },
    {
      iconLeft: <Icon name="LogOut" className="h-4 w-4" />,
      tone: "destructive",
      onSelect: () => {
        logout()
        // A full page load drops the query cache, so the next user cannot see this data.
        window.location.assign("/login")
      },
      children: "Log out",
    },
  ]

  return (
    <UserMenuPrimitive
      name={name}
      email={email}
      items={items}
      footer={
        workspace ? (
          <p className="px-2 py-1.5 text-xs text-muted-foreground">
            <span className="text-faint">Workspace</span> {workspace}
            {user?.role ? <span className="text-faint"> · {user.role}</span> : null}
          </p>
        ) : undefined
      }
    />
  )
}
