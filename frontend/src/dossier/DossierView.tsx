import { Box, Button, Group, Skeleton, Table, Text, Title } from '@mantine/core'
import { useMemo, useState, type ReactNode } from 'react'
import { flushSync } from 'react-dom'
import { useTranslation } from 'react-i18next'
import { useBans, useEarlyGame, useMacro, usePlan, usePool, useTeams, useTendencies } from '../api/hooks'
import { ROLES } from '../api/types'
import type { ChampionComfortOut, Role, TeamPoolOut } from '../api/types'
import { ChampionIcon } from '../champions/ChampionIcon'
import { useChampionName } from '../champions/localNames'
import { formatDate, formatNumber, formatPercent } from '../i18n/format'
import { useBriefWriter } from '../plan/BriefContext'
import { presetLabelKey } from '../plan/presets'
import { Recommendations } from '../plan/Recommendations'
import { useBriefRequest, usePlanRequest } from '../plan/usePlanRequest'
import { roleTitle } from '../scout/format'
import { DraftTendencies, DraftTendenciesLoading } from '../scout/DraftTendencies'
import { EarlyGame, EarlyGameLoading } from '../scout/EarlyGame'
import { MapTempo } from '../scout/MapTempo'
import { useScoutFilters } from '../scout/ScoutFiltersContext'
import { ErrorHint } from '../scout/TeamColumn'
import { useSeries } from '../series/SeriesContext'
import { EmptyTeams } from '../shell/EmptyTeams'
import { PageHeader } from '../shell/PageHeader'
import { tokens } from '../theme'
import { usePrintPageMargin } from './usePrintPageMargin'
import './dossier.css'

const BANS_SHOWN = 5
const CHAMPIONS_SHOWN = 3
const MISSING = '–'

/** Sections that are not needed to print: they can be left out when they are still on their way. */
type OptionalSection = 'plan' | 'brief'

const moment = (value: string) => Date.parse(value.length === 10 ? `${value}T00:00:00Z` : value)

/** The scouting window ends at the date chosen in Scout, and never after the cutoff of a replay. */
function windowEnd(chosen: string, replayCutoff: string | null): string {
  return replayCutoff !== null && moment(replayCutoff) < moment(chosen) ? replayCutoff : chosen
}

const boxStyle = { border: `1px solid ${tokens.border}`, borderRadius: 6, overflow: 'hidden' } as const

/** A titled, named section of the dossier; the print layout keeps it on one page. */
function Section({ label, title, children }: { label: string; title: string; children: ReactNode }) {
  return (
    <Box component="section" aria-label={label} className="dossier-section" style={boxStyle}>
      <Title order={2} fz={16} className="dossier-box-title" lh="24px" px={16} py={10} bg={tokens.boxHeader} style={{ borderBottom: `1px solid ${tokens.border}` }}>
        {title}
      </Title>
      <Box px={16} py={12}>
        {children}
      </Box>
    </Box>
  )
}

function TopChampions({ champions }: { champions: ChampionComfortOut[] }) {
  const { t } = useTranslation()
  const championName = useChampionName()
  if (champions.length === 0) {
    return (
      <Text c="dimmed" fz="sm">
        {t('common.noGames')}
      </Text>
    )
  }
  return (
    <Box component="ul" m={0} p={0} className="player-champions" style={{ listStyle: 'none', display: 'flex', flexDirection: 'column', gap: 4 }}>
      {champions.slice(0, CHAMPIONS_SHOWN).map((c) => (
        <Box component="li" key={c.champion_id} className="player-champion" style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
          <Box aria-hidden style={{ display: 'inline-flex' }}>
            <ChampionIcon name={c.champion_name} size={20} />
          </Box>
          <Text span fz="sm" fw={500}>
            {championName(c.champion_name)}
          </Text>
          <Text span aria-hidden c="dimmed" fz="sm" className="player-champion-compact" style={{ fontVariantNumeric: 'tabular-nums' }}>
            {t('dossier.players.compact', {
              games: c.games,
              winRate: formatPercent(c.win_rate_smoothed),
              comfort: formatPercent(c.comfort),
            })}
          </Text>
          <Text span c="dimmed" fz="sm" className="player-champion-figures" style={{ fontVariantNumeric: 'tabular-nums' }}>
            {t('dossier.players.figures', {
              games: c.games,
              winRate: formatPercent(c.win_rate_smoothed),
              comfort: formatPercent(c.comfort),
            })}
          </Text>
        </Box>
      ))}
    </Box>
  )
}

/** One row per role: the player who played it most, and that player's own three most comfortable champions. */
function PlayersTable({ pool }: { pool: TeamPoolOut }) {
  const { t } = useTranslation()
  return (
    <Table verticalSpacing={6} horizontalSpacing={8} fz="sm" withRowBorders style={{ '--table-border-color': tokens.borderMuted }}>
      <Table.Thead>
        <Table.Tr c="dimmed" fz="xs">
          <Table.Th fw={500} px={0}>
            {t('scout.role')}
          </Table.Th>
          <Table.Th fw={500}>{t('dossier.players.player')}</Table.Th>
          <Table.Th fw={500}>
            {t('dossier.players.topChampions')}
            <Text span aria-hidden fz="xs" fw={400} className="player-champions-legend">
              {` (${t('dossier.players.legend')})`}
            </Text>
          </Table.Th>
        </Table.Tr>
      </Table.Thead>
      <Table.Tbody>
        {ROLES.map((role: Role) => {
          // The API lists the players of a role by games played, most first.
          const player = pool.players[role]?.[0]
          return (
            <Table.Tr key={role} className="dossier-row">
              <Table.Th scope="row" fw={600} px={0} style={{ verticalAlign: 'top' }}>
                {roleTitle(role, t)}
              </Table.Th>
              <Table.Td style={{ verticalAlign: 'top' }}>{player?.name ?? MISSING}</Table.Td>
              <Table.Td>
                <TopChampions champions={player?.champions ?? []} />
              </Table.Td>
            </Table.Tr>
          )
        })}
      </Table.Tbody>
    </Table>
  )
}

/** Spec F-17: the printable page about the coming opponent, from the same data as Scout and Plan. */
export function DossierView() {
  const { t } = useTranslation()
  const championName = useChampionName()
  const { ours, opponent, bestOf, preset, asOf: replayCutoff } = useSeries()
  const { filters: chosen, leagues, patches, since } = useScoutFilters()
  const filters = useMemo(() => ({ ...chosen, asOf: windowEnd(chosen.asOf, replayCutoff) }), [chosen, replayCutoff])
  usePrintPageMargin()
  const teams = useTeams()
  // Nothing is fetched for the opponent until both teams are chosen.
  const scouted = ours && opponent ? opponent : null
  const pool = usePool(scouted, filters)
  const bans = useBans(scouted, filters)
  const macro = useMacro(scouted, filters)
  const tendencies = useTendencies(scouted, filters)
  const earlyGame = useEarlyGame(scouted, filters)
  const request = usePlanRequest()
  const plan = usePlan(request)
  const writer = useBriefWriter(useBriefRequest(request))
  const brief = writer.brief
  // What the visitor chose to print without. It only matters while that section is still pending.
  const [omitted, setOmitted] = useState<ReadonlySet<OptionalSection>>(new Set())
  // The moment the dossier was opened, so a re-render never changes the printed date.
  const [openedAt] = useState(() => new Date().toISOString())

  if (!ours || !opponent) {
    return (
      <Box className="dossier-page">
        <EmptyTeams />
      </Box>
    )
  }
  const byId = (id: string) => teams.data?.find((team) => team.team_id === id)
  const ourTeam = byId(ours)
  const theirTeam = byId(opponent)
  if (teams.isError) return <ErrorHint error={teams.error} />
  if (!ourTeam || !theirTeam) return <Skeleton height={420} />

  const presetKey = presetLabelKey(preset)
  const details = [
    t('plan.bestOf', { n: bestOf }),
    presetKey ? t(presetKey) : preset,
    t('dossier.window.asOf', { date: formatDate(filters.asOf) }),
    ...(since ? [t('dossier.window.since', { date: formatDate(since) })] : []),
    `${t('scout.leagues')}: ${leagues.length > 0 ? leagues.join(', ') : t('scout.allLeagues')}`,
    `${t('scout.patches')}: ${patches.length > 0 ? patches.join(', ') : t('scout.allPatches')}`,
    // The plan and the brief are computed by the server from the games before one date, without league or patch filters.
    ...(request?.as_of ? [t('dossier.window.plan', { date: formatDate(request.as_of) })] : []),
    t('dossier.generated', { date: formatDate(openedAt) }),
  ]
  // A plan that failed, including a refresh that failed while an older plan is still cached, is left out.
  const planData = plan.isSuccess && !plan.isPlaceholderData ? plan.data : null
  // The core scouting sections still on their way; one that failed counts as settled and shows its error.
  const corePending = [
    pool.isPending && t('dossier.players.section'),
    bans.isPending && t('dossier.bans.section'),
    tendencies.isPending && t('scout.tendencies.section', { team: theirTeam.name }),
    macro.isPending && t('scout.tempo.section', { team: theirTeam.name }),
    earlyGame.isPending && t('scout.earlyGame.section', { team: theirTeam.name }),
  ].filter((name): name is string => Boolean(name))
  // The plan is pending while it has no answer for this request yet, whether it is being fetched or only paused (for
  // example offline), and while an older plan is shown in its place. A request that cannot be made has no plan to wait
  // for, and one that failed is settled. A refresh in the background of a plan that is already right does not count.
  const planPending = request !== null && plan.status !== 'error' && (plan.isPending || plan.isPlaceholderData)
  const optionalPending: { id: OptionalSection; name: string }[] = [
    ...(planPending ? [{ id: 'plan' as const, name: t('dossier.plan.section') }] : []),
    ...(writer.isPending ? [{ id: 'brief' as const, name: t('plan.brief.section') }] : []),
  ]
  const waiting = [...corePending, ...optionalPending.map((section) => section.name)]
  const leftOut = optionalPending.filter((section) => omitted.has(section.id))
  const briefLeftOut = leftOut.some((section) => section.id === 'brief')
  const printWithout = () => {
    // The page must show the omission before the browser captures it.
    flushSync(() => setOmitted(new Set(optionalPending.map((section) => section.id))))
    window.print()
  }
  const briefWindow = writer.window
  const against = (bans.data ?? []).filter((b) => b.ban_rate_against_team > 0).slice(0, BANS_SHOWN)

  return (
    <Box className="dossier-page" style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
      <Box className="dossier-section">
        <PageHeader
          title={t('dossier.title', { opponent: theirTeam.name })}
          subtitle={t('dossier.versus', { ours: ourTeam.name })}
          right={
            <Group gap="xs">
              {corePending.length === 0 && optionalPending.length > 0 && (
                <Button variant="default" onClick={printWithout}>
                  {t('dossier.printWithout')}
                </Button>
              )}
              <Button disabled={waiting.length > 0} onClick={() => window.print()}>
                {t('dossier.print')}
              </Button>
            </Group>
          }
        />
        <Text c="dimmed" fz="sm" mt={4} data-testid="dossier-details">
          {details.join(' · ')}
        </Text>
        {waiting.length > 0 && (
          <Text role="status" c="dimmed" fz="sm" mt={4} className="dossier-waiting">
            {t('dossier.waiting', { sections: waiting.join(', ') })}
          </Text>
        )}
        {leftOut.length > 0 && (
          <Text c="dimmed" fz="sm" mt={4} data-testid="dossier-omitted">
            {t('dossier.omitted', { sections: leftOut.map((section) => section.name).join(', ') })}
          </Text>
        )}
      </Box>

      <Section label={t('dossier.players.section')} title={t('dossier.players.title')}>
        {pool.isError && <ErrorHint error={pool.error} />}
        {pool.isPending && <Skeleton height={240} />}
        {pool.data && <PlayersTable pool={pool.data} />}
      </Section>

      <Section label={t('dossier.bans.section')} title={t('dossier.bans.title')}>
        {bans.isError && <ErrorHint error={bans.error} />}
        {bans.isPending && <Skeleton height={24} />}
        {bans.data && against.length === 0 && (
          <Text c="dimmed" fz="sm">
            {t('scout.noBans')}
          </Text>
        )}
        {against.length > 0 && (
          <Box component="ul" m={0} p={0} style={{ listStyle: 'none', display: 'flex', flexWrap: 'wrap', gap: 8 }}>
            {against.map((b) => (
              <Box
                component="li"
                key={b.champion_id}
                px={10}
                h={24}
                fz="xs"
                style={{ display: 'inline-flex', alignItems: 'center', gap: 6, borderRadius: 9999, border: `1px solid ${tokens.border}` }}
              >
                {championName(b.champion_name)}
                <Text span c="dimmed" fz="xs" style={{ fontVariantNumeric: 'tabular-nums' }}>
                  {formatPercent(b.ban_rate_against_team)}
                </Text>
              </Box>
            ))}
          </Box>
        )}
      </Section>

      <Box className="dossier-columns">
        <Box className="dossier-section" p={16} style={boxStyle}>
          {tendencies.isError && <ErrorHint error={tendencies.error} />}
          {tendencies.isPending && <DraftTendenciesLoading teamName={theirTeam.name} />}
          {tendencies.data && <DraftTendencies teamName={theirTeam.name} tendencies={tendencies.data} compact />}
        </Box>
        <Box className="dossier-section" p={16} style={boxStyle}>
          {macro.isError && <ErrorHint error={macro.error} />}
          {macro.isPending && <Skeleton height={240} />}
          {macro.data && <MapTempo teamName={theirTeam.name} macro={macro.data} compact />}
        </Box>
      </Box>

      <Box className="dossier-section" p={16} style={boxStyle}>
        {earlyGame.isError && (
          <>
            <Text fw={600} mb={8} className="dossier-box-title">
              {t('scout.earlyGame.title')}
            </Text>
            <ErrorHint error={earlyGame.error} />
          </>
        )}
        {earlyGame.isPending && <EarlyGameLoading teamName={theirTeam.name} />}
        {earlyGame.data && <EarlyGame teamName={theirTeam.name} earlyGame={earlyGame.data} compact />}
      </Box>

      {/* A plan that cannot be computed, or a series that is over, leaves its sections out instead of failing the page. */}
      {planData && (
        <Box component="section" aria-label={t('dossier.plan.section')} className="dossier-section">
          <Recommendations items={planData.recommendations} nextGame={planData.games[0]?.game_number ?? 1} />
        </Box>
      )}

      {brief && !briefLeftOut && (
        <Section label={t('plan.brief.section')} title={t('plan.brief.title')}>
          {briefWindow && (
            <Text c="dimmed" fz="xs" mb={8} data-testid="dossier-brief-window">
              {[
                ...(briefWindow.as_of ? [t('dossier.window.asOf', { date: formatDate(briefWindow.as_of) })] : []),
                ...(briefWindow.since ? [t('dossier.window.since', { date: formatDate(briefWindow.since) })] : []),
                `${t('scout.leagues')}: ${briefWindow.leagues.length > 0 ? briefWindow.leagues.join(', ') : t('scout.allLeagues')}`,
                `${t('scout.patches')}: ${briefWindow.patches.length > 0 ? briefWindow.patches.join(', ') : t('scout.allPatches')}`,
              ].join(' · ')}
            </Text>
          )}
          <Text fz="sm" lang="en" style={{ whiteSpace: 'pre-line' }}>
            {brief.text}
          </Text>
          <Text c="dimmed" fz="xs" mt={8}>
            {t('plan.brief.credit', { model: brief.model, seconds: formatNumber(brief.seconds, 1) })}
          </Text>
        </Section>
      )}
    </Box>
  )
}
