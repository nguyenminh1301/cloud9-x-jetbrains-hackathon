import { TextInput } from '@mantine/core'
import { useEffect, useId, useMemo, useRef, useState, type KeyboardEvent } from 'react'
import { useTranslation } from 'react-i18next'
import type { ChampionOut } from '../api/types'
import { ChampionIcon } from '../champions/ChampionIcon'
import { searchKey, useChampionName } from '../champions/localNames'

export interface ChampionSearchProps {
  champions: ChampionOut[]
  /** Champion ids that may be chosen now; null while loading, after a failed load, or when nothing is choosable. */
  legal: ReadonlySet<string> | null
  /** The legal set for `step` is being fetched; false once it has arrived or its request failed. */
  pending: boolean
  /** Why an illegal champion is unavailable, already translated; null falls back to the generic "Unavailable". */
  reason: (championId: string) => string | null
  /**
   * Identifies the draft step being entered: the exact draft request, including the games so far and who drafts
   * first. At most one champion is chosen per step. An Enter pressed while the step's legal set is pending waits for
   * that set, and is dropped as soon as the step changes or its request fails.
   */
  step: string
  /** No step left to enter; the input is disabled. */
  disabled: boolean
  label: string
  onChoose: (championId: string) => void
  onUndo: () => void
}

const MAX_MATCHES = 8
const DIMMED = '#5c5c63'
const HIGHLIGHT = '#122338'

/** Champions whose English or localized name starts with or contains the query, prefix matches first. */
function findMatches(champions: ChampionOut[], query: string, championName: (englishName: string) => string, language: string): ChampionOut[] {
  const q = searchKey(query)
  if (!q) return []
  const prefix: ChampionOut[] = []
  const contains: ChampionOut[] = []
  for (const champion of champions) {
    const keys = [searchKey(champion.name), searchKey(championName(champion.name))]
    if (keys.some((key) => key.startsWith(q))) prefix.push(champion)
    else if (keys.some((key) => key.includes(q))) contains.push(champion)
  }
  const byName = (a: ChampionOut, b: ChampionOut) => championName(a.name).localeCompare(championName(b.name), language)
  return [...prefix.sort(byName), ...contains.sort(byName)].slice(0, MAX_MATCHES)
}

/** Keyboard-first champion entry: type, arrow between legal matches, Enter to choose, Backspace on empty to undo. */
export function ChampionSearch({ champions, legal, pending, reason, step, disabled, label, onChoose, onUndo }: ChampionSearchProps) {
  const { t, i18n } = useTranslation()
  const championName = useChampionName()
  const [query, setQuery] = useState('')
  const [picked, setPicked] = useState<string | null>(null)
  // An Enter pressed before the step's legal set arrived: the champion it meant and the step it was meant for.
  const [queued, setQueued] = useState<{ championId: string; step: string } | null>(null)
  const [queuedStep, setQueuedStep] = useState(step)
  // The step a champion was already chosen for, so a queued and a direct Enter cannot both record it.
  const chosenFor = useRef<string | null>(null)
  const inputRef = useRef<HTMLInputElement>(null)
  const listId = useId()

  const matches = useMemo(() => findMatches(champions, query, championName, i18n.language), [champions, query, championName, i18n.language])
  const isLegal = (id: string) => legal?.has(id) ?? false
  const legalMatches = matches.filter((m) => isLegal(m.champion_id))
  // A stale pick (query changed, champion no longer a legal match) falls back to the first legal match.
  const highlighted = legalMatches.find((m) => m.champion_id === picked)?.champion_id ?? legalMatches[0]?.champion_id ?? null
  const optionId = (id: string) => `${listId}-${id}`

  useEffect(() => {
    if (!disabled) inputRef.current?.focus()
  }, [disabled])

  // A waiting Enter belongs to one step: leaving that step, or a failed request for it, drops the Enter at once and
  // keeps the typed text, so returning to the step or a later refetch never records it without a new Enter.
  if (queuedStep !== step) {
    setQueuedStep(step)
    setQueued(null)
  } else if (queued !== null && legal === null && !pending) {
    setQueued(null)
  }

  useEffect(() => {
    chosenFor.current = null
  }, [step])

  /** Records a champion for the current step, at most once per step; returns whether it did. */
  function record(id: string): boolean {
    if (chosenFor.current === step) return false
    chosenFor.current = step
    onChoose(id)
    setQuery('')
    setPicked(null)
    return true
  }

  // Coaches type the next name while the board is still fetching the step, so their Enter is kept until the legal set
  // arrives. It locks in only a champion that is legal for the same step; otherwise the text stays with its notes.
  useEffect(() => {
    if (queued === null || legal === null) return
    setQueued(null)
    if (queued.step === step && legal.has(queued.championId)) record(queued.championId)
    // `record` reads the current step and onChoose, which are already dependencies.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [queued, legal, step, onChoose])

  function choose(id: string) {
    if (record(id)) inputRef.current?.focus()
  }

  function move(delta: 1 | -1) {
    if (highlighted === null) return
    const next = legalMatches[legalMatches.findIndex((m) => m.champion_id === highlighted) + delta]
    if (next) setPicked(next.champion_id)
  }

  function onKeyDown(event: KeyboardEvent<HTMLInputElement>) {
    if (event.key === 'ArrowDown') {
      event.preventDefault()
      move(1)
    } else if (event.key === 'ArrowUp') {
      event.preventDefault()
      move(-1)
    } else if (event.key === 'Enter') {
      event.preventDefault()
      if (highlighted !== null) choose(highlighted)
      else if (legal === null && pending) {
        const championId = picked ?? matches[0]?.champion_id
        if (championId) setQueued({ championId, step })
      }
    } else if (event.key === 'Escape') {
      setQuery('')
      setPicked(null)
      setQueued(null)
    } else if (event.key === 'Backspace' && query === '') {
      event.preventDefault()
      onUndo()
    }
  }

  const open = matches.length > 0

  return (
    <div style={{ position: 'relative' }}>
      <TextInput
        ref={inputRef}
        size="sm"
        placeholder={t('board.search.placeholder')}
        aria-label={label}
        value={query}
        disabled={disabled}
        autoComplete="off"
        onChange={(event) => {
          setQuery(event.currentTarget.value)
          setPicked(null)
          setQueued(null)
        }}
        onKeyDown={onKeyDown}
        role="combobox"
        aria-expanded={open}
        aria-controls={listId}
        aria-autocomplete="list"
        aria-activedescendant={highlighted ? optionId(highlighted) : undefined}
      />
      <div
        id={listId}
        role="listbox"
        aria-label={t('board.search.matches')}
        hidden={!open}
        style={{ marginTop: 4, border: '1px solid #2e2e33', borderRadius: 6, background: '#111111', overflow: 'hidden' }}
      >
        {matches.map((champion) => {
          const ok = isLegal(champion.champion_id)
          const selected = champion.champion_id === highlighted
          return (
            <div
              key={champion.champion_id}
              id={optionId(champion.champion_id)}
              role="option"
              aria-selected={selected}
              aria-disabled={!ok || undefined}
              // Keep focus in the input so the keyboard flow is not interrupted by a click.
              onMouseDown={(event) => event.preventDefault()}
              onClick={() => ok && choose(champion.champion_id)}
              style={{
                display: 'flex',
                alignItems: 'center',
                gap: 8,
                height: 32,
                padding: '0 8px',
                fontSize: 14,
                cursor: ok ? 'pointer' : 'default',
                color: ok ? '#f2f2f3' : DIMMED,
                background: selected ? HIGHLIGHT : 'transparent',
              }}
            >
              <ChampionIcon name={champion.name} size={22} />
              <span style={{ flex: 1 }}>{championName(champion.name)}</span>
              <span style={{ fontSize: 12, color: ok ? '#a1a1a8' : DIMMED }}>
                {ok ? t('board.search.available') : (reason(champion.champion_id) ?? t('board.search.unavailable'))}
              </span>
            </div>
          )
        })}
      </div>
    </div>
  )
}
