import { keepPreviousData, useMutation, useQuery } from '@tanstack/react-query'
import {
  getBans,
  getBrief,
  getChampions,
  getDraftNext,
  getEarlyGame,
  getEvaluation,
  getMacro,
  getHealth,
  getMeta,
  getPlan,
  getPool,
  getSeriesDetail,
  getSeriesList,
  getTeams,
  getTendencies,
} from './client'
import type { DraftNextRequest, PlanRequest, ScoutFilters } from './types'

export const useTeams = () => useQuery({ queryKey: ['teams'], queryFn: getTeams })
export const useMeta = () => useQuery({ queryKey: ['meta'], queryFn: getMeta })
export const useHealth = () => useQuery({ queryKey: ['health'], queryFn: getHealth, staleTime: Infinity })
export const useBrief = () => useMutation({ mutationFn: getBrief })
export const useEvaluation = () => useQuery({ queryKey: ['evaluation'], queryFn: getEvaluation })
export const useChampions = () => useQuery({ queryKey: ['champions'], queryFn: getChampions, staleTime: Infinity })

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

export const useMacro = (teamId: string | null, filters: ScoutFilters) =>
  useQuery({
    queryKey: ['macro', teamId, filters],
    queryFn: () => getMacro(teamId as string, filters),
    enabled: teamId !== null,
  })

export const useTendencies = (teamId: string | null, filters: ScoutFilters) =>
  useQuery({
    queryKey: ['tendencies', teamId, filters],
    queryFn: () => getTendencies(teamId as string, filters),
    enabled: teamId !== null,
  })

export const useEarlyGame = (teamId: string | null, filters: ScoutFilters) =>
  useQuery({
    queryKey: ['early-game', teamId, filters],
    queryFn: () => getEarlyGame(teamId as string, filters),
    enabled: teamId !== null,
  })

export const usePlan = (body: PlanRequest | null) =>
  useQuery({
    queryKey: ['plan', body],
    queryFn: () => getPlan(body as PlanRequest),
    enabled: body !== null,
    // Changing the format or rules keeps the last plan on screen while the new one is computed.
    placeholderData: keepPreviousData,
  })

export const useDraftNext = (body: DraftNextRequest | null) =>
  useQuery({
    queryKey: ['draft-next', body],
    queryFn: () => getDraftNext(body as DraftNextRequest),
    enabled: body !== null,
    placeholderData: keepPreviousData,
  })

export const useSeriesList = (teamId: string | null) =>
  useQuery({ queryKey: ['series-list', teamId], queryFn: () => getSeriesList(teamId) })

export const useSeriesDetail = (seriesId: string | null) =>
  useQuery({
    queryKey: ['series', seriesId],
    queryFn: () => getSeriesDetail(seriesId as string),
    enabled: seriesId !== null,
    staleTime: Infinity,
  })
