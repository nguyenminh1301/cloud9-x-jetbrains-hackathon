import { useQueryClient } from '@tanstack/react-query'
import { createContext, useCallback, useContext, useMemo, useReducer, type ReactNode } from 'react'
import { ApiError, getBrief } from '../api/client'
import type { BriefOut, BriefRequest } from '../api/types'

interface WrittenBrief {
  /** The request the brief was written for: the plan, the cutoff and the Scout window it used. */
  request: BriefRequest
  brief: BriefOut
}

/** Everything is kept per request key, so a write for one request never touches the state of another. */
interface BriefState {
  written: ReadonlyMap<string, WrittenBrief>
  /** Writes still running for each key; a rewrite can overlap the write it replaces. */
  inFlight: ReadonlyMap<string, number>
  failed: ReadonlyMap<string, Error>
}

type BriefEvent =
  | { type: 'started'; key: string }
  | { type: 'written'; key: string; entry: WrittenBrief }
  | { type: 'failed'; key: string; error: Error }

const without = <V,>(map: ReadonlyMap<string, V>, key: string): Map<string, V> => {
  const next = new Map(map)
  next.delete(key)
  return next
}

function finished(inFlight: ReadonlyMap<string, number>, key: string): Map<string, number> {
  const left = (inFlight.get(key) ?? 1) - 1
  return left > 0 ? new Map(inFlight).set(key, left) : without(inFlight, key)
}

function briefReducer(state: BriefState, event: BriefEvent): BriefState {
  switch (event.type) {
    case 'started':
      return {
        ...state,
        inFlight: new Map(state.inFlight).set(event.key, (state.inFlight.get(event.key) ?? 0) + 1),
        failed: without(state.failed, event.key),
      }
    case 'written':
      return {
        ...state,
        written: new Map(state.written).set(event.key, event.entry),
        inFlight: finished(state.inFlight, event.key),
      }
    case 'failed':
      return { ...state, inFlight: finished(state.inFlight, event.key), failed: new Map(state.failed).set(event.key, event.error) }
  }
}

const emptyState: BriefState = { written: new Map(), inFlight: new Map(), failed: new Map() }

interface BriefStore {
  state: BriefState
  write: (request: BriefRequest) => void
}

const BriefContext = createContext<BriefStore | null>(null)

export const briefKey = (request: BriefRequest) => JSON.stringify(request)

/**
 * Writes prep briefs and keeps every one written in memory, by the full request it was written for. The requests run
 * here, above every page, so a brief that finishes after the visitor left Plan is still stored and the dossier can
 * print it without asking again.
 */
export function BriefProvider({ children }: { children: ReactNode }) {
  const queryClient = useQueryClient()
  const [state, dispatch] = useReducer(briefReducer, emptyState)
  const write = useCallback(
    (request: BriefRequest) => {
      const key = briefKey(request)
      dispatch({ type: 'started', key })
      getBrief(request).then(
        (brief) => dispatch({ type: 'written', key, entry: { request, brief } }),
        (error: Error) => {
          // The server lost its key since the page loaded: hide the feature.
          if (error instanceof ApiError && error.status === 503) void queryClient.invalidateQueries({ queryKey: ['health'] })
          dispatch({ type: 'failed', key, error })
        },
      )
    },
    [queryClient],
  )
  const value = useMemo(() => ({ state, write }), [state, write])
  return <BriefContext.Provider value={value}>{children}</BriefContext.Provider>
}

function useBriefStore(): BriefStore {
  const value = useContext(BriefContext)
  if (!value) throw new Error('The brief store must be used inside BriefProvider')
  return value
}

export interface BriefWriter {
  /** The brief written in this session for exactly this request, or null. */
  brief: BriefOut | null
  /** The request that brief was written for, which names the data window it used. */
  window: BriefRequest | null
  /** A brief for this request is being written now. */
  isPending: boolean
  /** The last attempt for this request failed. */
  error: Error | null
  write: () => void
}

/**
 * The brief for one request. A brief written for another request is never returned, and a rewrite keeps the
 * earlier text until the new one has arrived.
 */
export function useBriefWriter(request: BriefRequest | null): BriefWriter {
  const { state, write: store } = useBriefStore()
  const key = request ? briefKey(request) : null
  const entry = key === null ? undefined : state.written.get(key)
  const write = useCallback(() => {
    if (request) store(request)
  }, [store, request])
  return {
    brief: entry?.brief ?? null,
    window: entry?.request ?? null,
    isPending: key !== null && (state.inFlight.get(key) ?? 0) > 0,
    error: (key !== null && state.failed.get(key)) || null,
    write,
  }
}
