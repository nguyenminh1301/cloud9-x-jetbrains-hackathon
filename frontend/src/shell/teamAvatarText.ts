import { tokens } from '../theme'

/** Two to three letters that stand for a team: "T1", "FX" for FearX, "CK" for Cloud9 Kia, "BF" for BNK FearX, "100" for 100 Thieves. */
export function monogram(name: string): string {
  const words = name.trim().split(/\s+/).filter(Boolean)
  if (words.length === 0) return '?'
  const letters = (word: string) => Array.from(word)
  // A name that opens with a number, such as "100 Thieves", is known by that number.
  if (/^\d+$/.test(words[0]) && words.length > 1) return words[0]
  if (words.length > 1) return words.slice(0, 3).map((w) => letters(w)[0]).join('').toUpperCase()
  const [word] = words
  // A short tag such as "T1" or "G2" already is the monogram; longer one-word names use their capitals and digits.
  if (letters(word).length <= 3) return word.toUpperCase()
  const marks = word.match(/[\p{Lu}\p{N}]/gu)
  if (marks && marks.length >= 2) return marks.slice(0, 3).join('')
  return letters(word).slice(0, 2).join('').toUpperCase()
}

/** A fixed hue per league, so teams of one league share a colour and the same league always looks the same. */
export function leagueColor(league: string | null | undefined): string {
  if (!league) return tokens.selected
  let hash = 0
  for (const char of league) hash = (hash * 31 + char.charCodeAt(0)) >>> 0
  // Low lightness keeps the white monogram above a 4.5:1 contrast on every hue.
  return `hsl(${hash % 360} 42% 30%)`
}
