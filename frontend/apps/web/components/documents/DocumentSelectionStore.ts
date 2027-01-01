/**
 * Which document is open in the detail drawer. A global store, because several pages open the
 * same drawer, mounted in the app layout.
 */

import { create } from "zustand"

interface DocumentSelectionState {
  selectedId: string | null
  openDetail: (id: string) => void
  closeDetail: () => void
}

export const useDocumentSelectionStore = create<DocumentSelectionState>((set) => ({
  selectedId: null,
  openDetail: (selectedId) => set({ selectedId }),
  closeDetail: () => set({ selectedId: null }),
}))
