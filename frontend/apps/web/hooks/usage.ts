"use client"

import { useQuery } from "@tanstack/react-query"

import { getUsageByType, getUsageEvents, getUsageSummary } from "@/services/usage"

export const useUsageSummary = () =>
  useQuery({ queryKey: ["usage", "summary"], queryFn: ({ signal }) => getUsageSummary(signal) })

export const useUsageByType = () =>
  useQuery({ queryKey: ["usage", "by-type"], queryFn: ({ signal }) => getUsageByType(signal) })

export const useUsageEvents = () =>
  useQuery({ queryKey: ["usage", "events"], queryFn: ({ signal }) => getUsageEvents(signal) })
