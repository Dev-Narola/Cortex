# ADR 0004: Four fixed roles

- Status: accepted
- Date: 2026-07-22, corrected 2026-12-30

## Context

Not everybody in a workspace should be able to delete documents or invite people. The rights must be easy to explain and easy to check in code.

## Decision

Four roles in a fixed order: `viewer` < `member` < `admin` < `owner`. Each role can do everything that the lower ones can.

The role is a column of the `users` table. A user belongs to exactly one workspace. (An early plan had a separate table between users and workspaces. It was not built.)

A route names the lowest role it needs, with `require_member` or `require_admin` in `Cortex/src/core/dependencies.py`. Only an owner can give or remove `admin` and `owner`, or deactivate an admin and reset their password. The last active owner cannot be removed. The full table is in [security.md](../security.md).

## Why not single permissions

A list of rights for each user ("may upload", "may not delete") is more flexible. It is also harder to understand, harder to test, and nobody asked for it. A single order needs one comparison.

## Consequences

- A right that does not fit the order cannot be given, for example "may read the audit log but may not invite people".
- A person in two workspaces has two accounts with the same e-mail address. Login then asks which workspace they mean.
- API keys do not have a role. They have scopes, which are narrower.
- The web app hides what a role cannot do. That is only for comfort. The API checks every request.
