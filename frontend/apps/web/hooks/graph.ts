"use client"

import { skipToken, useQuery } from "@tanstack/react-query"

import {
  getEntity,
  getGraphOverview,
  listEntityNeighbors,
  listEntityRelations,
  searchGraph,
} from "@/services/graph"

/** The entities shown before a search or a selection. */
export const useKGOverview = (enabled: boolean) =>
  useQuery({
    queryKey: ["kg", "overview"],
    queryFn: ({ signal }) => getGraphOverview(signal),
    enabled,
  })

/** From two characters on: one matches almost every name. */
export const useKGSearch = (query: string) =>
  useQuery({
    queryKey: ["kg", "search", query],
    queryFn: query.length > 1 ? ({ signal }) => searchGraph(query, signal) : skipToken,
  })

// The next three are off while no entity is selected.

export const useKGEntity = (id: string | null) =>
  useQuery({
    queryKey: ["kg", "entity", id],
    queryFn: id ? ({ signal }) => getEntity(id, signal) : skipToken,
  })

export const useKGEntityRelations = (id: string | null) =>
  useQuery({
    queryKey: ["kg", "relations", id],
    queryFn: id ? ({ signal }) => listEntityRelations(id, signal) : skipToken,
  })

export const useKGEntityNeighbors = (id: string | null) =>
  useQuery({
    queryKey: ["kg", "neighbors", id],
    queryFn: id ? ({ signal }) => listEntityNeighbors(id, signal) : skipToken,
  })
