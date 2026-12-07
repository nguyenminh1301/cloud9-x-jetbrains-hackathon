/** Team names whose logo file exists in `public/teams/`; a team outside this set shows its monogram. */
const LOGO_SLUGS: ReadonlySet<string> = new Set([
  '100-thieves',
  'bnk-fearx',
  'cloud9-kia',
  'cupid-esports',
  'dignitas',
  'disguised',
  'dn-freecs',
  'dplus-kia',
  'drx',
  'fluxo-w7m',
  'flyquest',
  'fnatic',
  'fuego',
  'furia',
  'g2-esports',
  'gen-g-esports',
  'giantx',
  'hanwha-life-esports',
  'isurus',
  'karmine-corp',
  'karmine-corp-blue',
  'kt-rolster',
  'leviat-n',
  'los-ratones',
  'loud',
  'lyon',
  'maryville-university',
  'movistar-koi',
  'natus-vincere',
  'nongshim-red-force',
  'oksavingsbank-brion',
  'pain-gaming',
  'red-kalunga',
  'rogue',
  'sentinels',
  'shifters',
  'shopify-rebellion',
  'sk-gaming',
  't1',
  'team-heretics',
  'team-liquid-alienware',
  'team-vitality',
  'vivo-keyd-stars',
  'zeu5-esports',
])

/** The file name a team's logo is stored under: lower case, with every run of other characters as one hyphen. */
export function logoSlug(name: string): string {
  return name.trim().toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '')
}

/** The address of a team's logo, or null when the app has none for it. */
export function teamLogoUrl(name: string): string | null {
  const slug = logoSlug(name)
  return LOGO_SLUGS.has(slug) ? `${import.meta.env.BASE_URL}teams/${slug}.png` : null
}
