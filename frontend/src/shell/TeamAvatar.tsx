import { Box } from '@mantine/core'
import { useState } from 'react'
import { leagueColor, monogram } from './teamAvatarText'
import { teamLogoUrl } from './teamLogos'

interface TeamAvatarProps {
  name: string
  league?: string | null
  size?: number
  /** An outline in the team's side colour, so the blue and orange teams stay recognisable. */
  ring?: string
  /** Hide it from assistive technology where the full name is already written next to it. */
  decorative?: boolean
}

/** A circular badge for a team: its logo on a white disc when the app bundles one, otherwise a monogram. */
export function TeamAvatar({ name, league, size = 24, ring, decorative = false }: TeamAvatarProps) {
  const text = monogram(name)
  const logo = teamLogoUrl(name)
  const [logoFailed, setLogoFailed] = useState(false)
  const showLogo = logo !== null && !logoFailed
  return (
    <Box
      component="span"
      role={decorative ? undefined : 'img'}
      aria-label={decorative ? undefined : name}
      aria-hidden={decorative ? true : undefined}
      data-team-avatar
      w={size}
      h={size}
      style={{
        display: 'inline-flex',
        alignItems: 'center',
        justifyContent: 'center',
        flex: 'none',
        borderRadius: '50%',
        background: showLogo ? '#ffffff' : leagueColor(league),
        color: '#ffffff',
        fontWeight: 600,
        fontSize: Math.round(size * (text.length > 2 ? 0.34 : 0.42)),
        letterSpacing: 0,
        lineHeight: 1,
        boxShadow: ring ? `0 0 0 2px ${ring}` : undefined,
        userSelect: 'none',
        overflow: 'hidden',
      }}
    >
      {showLogo ? (
        <img
          src={logo}
          alt=""
          draggable={false}
          onError={() => setLogoFailed(true)}
          style={{ width: '100%', height: '100%', padding: Math.round(size * 0.16), objectFit: 'contain', boxSizing: 'border-box' }}
        />
      ) : (
        text
      )}
    </Box>
  )
}
