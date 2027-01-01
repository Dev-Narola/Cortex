/** The query keys of the conversations. `lists` covers the lists of every length. */

export const conversationsKeys = {
  lists: ["conversations", "list"],
  list: (limit: number) => ["conversations", "list", limit],
  detail: (id: string) => ["conversations", id],
}
