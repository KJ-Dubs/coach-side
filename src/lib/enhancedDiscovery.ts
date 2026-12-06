import { normalizeIndex, searchScore } from './playIndex'
import { normalizeCategory, type Play } from './types'

const EXTRA_SYNONYMS: Record<string, string[]> = {
  '5out': ['5 Out'], '5-out': ['5 Out'], '4out': ['4 Out 1 In'], '4-out': ['4 Out 1 In'],
  horns: ['Horns'], 'buzzer-beater': ['Last shot'], 'buzzer': ['Last shot'],
  'late-clock': ['Under 10 seconds', 'Under 5 seconds', 'Last shot'],
  'need-3': ['3-point look'], 'need-three': ['3-point look'],
  pnr: ['Ball screen'], 'pick-and-roll': ['Ball screen'], 'pick-and-pop': ['Ball screen'],
  pindown: ['Down screen'], 'away-screen': ['Off-ball screen'], 'dho': ['Handoff'],
  'man-to-man': ['Man to man'], 'full-court-press': ['Full court press'],
  'baseline-out': ['BLOB', 'Baseline out of bounds'], 'sideline-out': ['SLOB', 'Sideline out of bounds'],
}

const normalizedQuery = (query: string) => query.trim().toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim()

export function enhancedPlayScore(play: Play, query: string): number {
  const base = searchScore({ ...play, ...normalizeIndex(play), creator: play.library_author_name }, query)
  const haystack = [
    play.name, play.category, play.situation ?? '', ...Object.values(normalizeIndex(play)).flat(),
  ].join(' ').toLowerCase()
  const words = normalizedQuery(query).split(' ').filter(Boolean)
  let extra = 0
  for (const [phrase, mappings] of Object.entries(EXTRA_SYNONYMS)) {
    const normalizedPhrase = phrase.replace(/-/g, ' ')
    if (!normalizedQuery(query).includes(normalizedPhrase) && !words.includes(phrase)) continue
    for (const mapping of mappings) if (haystack.includes(mapping.toLowerCase())) extra += 6
  }
  return base + extra
}

export function rankEnhancedPlays(plays: Play[], query: string): Play[] {
  if (!query.trim()) return [...plays]
  return [...plays].sort((a, b) =>
    enhancedPlayScore(b, query) - enhancedPlayScore(a, query) ||
    a.name.localeCompare(b.name) || a.id.localeCompare(b.id),
  )
}

export type PlayCollection = {
  key: string
  label: string
  hint: string
  match: (play: Play) => boolean
}

export const PLAY_COLLECTIONS: PlayCollection[] = [
  { key: 'zone', label: 'Zone offense', hint: 'Saved plays indexed against zone defenses', match: (play) =>
    normalizeIndex(play).defenses.some((value) => value.toLowerCase().includes('zone')) },
  { key: 'oob', label: 'BLOB / SLOB', hint: 'Baseline and sideline out-of-bounds plays', match: (play) =>
    ['BLOB', 'SLOB'].includes(normalizeCategory(play.category)) },
  { key: 'press', label: 'Press break', hint: 'Saved press-break plays and press defenses', match: (play) =>
    normalizeCategory(play.category) === 'Press Break' || normalizeIndex(play).defenses.includes('Full court press') },
  { key: 'late', label: 'Late clock', hint: 'Plays with a saved time-pressure index', match: (play) => {
    const time = normalizeIndex(play).time_pressure
    return !!time && time !== 'No rush'
  } },
  { key: 'three', label: '3-point looks', hint: 'Plays indexed for a three-point outcome', match: (play) =>
    normalizeIndex(play).outcomes.includes('3-point look') },
]

export function playCoachingCue(play: Play): string {
  const index = normalizeIndex(play)
  return [
    index.defenses.length ? `vs ${index.defenses.join(' / ')}` : null,
    index.outcomes[0] ?? null,
    index.primary_actions[0] ?? null,
    index.time_pressure && index.time_pressure !== 'No rush' ? index.time_pressure : null,
  ].filter((value): value is string => !!value).join(' · ')
}
