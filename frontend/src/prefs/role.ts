import { useSyncExternalStore } from 'react'
import { readJson, writeJson } from './storage'

export type Role = 'player' | 'coach'

const KEY = 'fsp.role'
const isRole = (v: unknown): v is Role => v === 'player' || v === 'coach'

const listeners = new Set<() => void>()

/** The role the visitor chose on the Start page, or null before they chose. */
export const getRole = (): Role | null => readJson<Role | null>(KEY, null, (v): v is Role | null => v === null || isRole(v))

export const setRole = (role: Role): void => {
  writeJson(KEY, role)
  listeners.forEach((listener) => listener())
}

function subscribe(listener: () => void) {
  listeners.add(listener)
  return () => {
    listeners.delete(listener)
  }
}

/** The chosen role as state: a component using it renders again when the Start page saves a new choice. */
export const useRole = (): Role | null => useSyncExternalStore(subscribe, getRole)
