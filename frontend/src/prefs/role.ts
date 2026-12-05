import { readJson, writeJson } from './storage'

export type Role = 'player' | 'coach'

const KEY = 'fsp.role'
const isRole = (v: unknown): v is Role => v === 'player' || v === 'coach'

/** The role the visitor chose on the Start page, or null before they chose. */
export const getRole = (): Role | null => readJson<Role | null>(KEY, null, (v): v is Role | null => v === null || isRole(v))

export const setRole = (role: Role): void => writeJson(KEY, role)
