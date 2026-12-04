import { useQuery } from '@tanstack/react-query'
import { getBans, getEvaluation, getMeta, getPool, getTeams } from './client'
import type { ScoutFilters } from './types'

export const useTeams = () => useQuery({ queryKey: ['teams'], queryFn: getTeams })
export const useMeta = () => useQuery({ queryKey: ['meta'], queryFn: getMeta })
export const useEvaluation = () => useQuery({ queryKey: ['evaluation'], queryFn: getEvaluation })

export const usePool = (teamId: string | null, filters: ScoutFilters) =>
  useQuery({
    queryKey: ['pool', teamId, filters],
    queryFn: () => getPool(teamId as string, filters),
    enabled: teamId !== null,
  })

export const useBans = (teamId: string | null, filters: ScoutFilters) =>
  useQuery({
    queryKey: ['bans', teamId, filters],
    queryFn: () => getBans(teamId as string, filters),
    enabled: teamId !== null,
  })
