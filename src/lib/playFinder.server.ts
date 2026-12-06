import { CoachSideError, requireCoachTeam, type Db } from './coachside/service'
import { playFinderFilterLabels, rankPlayFinderCandidates, type PlayFinderCandidate, type PlayFinderConstraints } from './playFinder'
import type { Play } from './types'

function publicPlay(row: Record<string, unknown>): Play {
  return {
    id: String(row['id']),
    team_id: null,
    name: String(row['name'] ?? 'Play'),
    category: String(row['category'] ?? 'Offense'),
    attack_basket: String(row['attack_basket'] ?? 'right'),
    is_shared: true,
    share_token: (row['share_token'] as string | null) ?? null,
    published_to_library: true,
    published_at: (row['published_at'] as string | null) ?? null,
    situation: (row['situation'] as string | null) ?? null,
    defense_faced: (row['defense_faced'] as string | null) ?? null,
    outcome: (row['outcome'] as string | null) ?? null,
    primary_actions: (row['primary_actions'] as string[] | null) ?? [],
    time_pressure: (row['time_pressure'] as string | null) ?? null,
    tags: (row['tags'] as string[] | null) ?? [],
    concepts: (row['concepts'] as string[] | null) ?? [],
    defenses: (row['defenses'] as string[] | null) ?? [],
    outcomes: (row['outcomes'] as string[] | null) ?? [],
  }
}

export async function findPlaysForCoach(
  db: Db,
  userId: string,
  teamId: string,
  constraints: PlayFinderConstraints,
) {
  const { team } = await requireCoachTeam(db, teamId)
  const { data: enabled, error: flagError } = await db.rpc('feature_control_enabled', {
    _feature_key: 'ai_play_search', _team_id: teamId,
  })
  if (flagError) throw new CoachSideError('SERVER_ERROR', 'Could not check AI Play Finder availability.')
  if (enabled !== true) throw new CoachSideError('NO_ACCESS', 'AI Play Finder is not enabled for this team.')

  const [playsResult, assignmentsResult, publicResult] = await Promise.all([
    db.from('plays').select('*').order('created_at', { ascending: false }).limit(500),
    db.from('play_team_assignments').select('play_id,team_id').eq('team_id', teamId).limit(500),
    db.rpc('library_feed', { _creator: null }),
  ])
  if (playsResult.error || assignmentsResult.error || publicResult.error) {
    throw new CoachSideError('SERVER_ERROR', 'Could not load the authorized play library.')
  }

  const assigned = new Set((assignmentsResult.data ?? []).map((row: { play_id: string }) => row.play_id))
  const candidates = new Map<string, PlayFinderCandidate>()
  for (const play of (playsResult.data ?? []) as Play[]) {
    const onSelectedTeam = play.team_id === teamId || assigned.has(play.id)
    const ownPersonal = play.created_by === userId && (!play.team_id || play.team_id === teamId)
    if (!onSelectedTeam && !ownPersonal) continue
    candidates.set(play.id, {
      play,
      href: `/plays/${play.id}/view`,
      source: onSelectedTeam ? 'team' : 'personal',
      authorLabel: play.library_author_name,
    })
  }
  for (const row of (publicResult.data ?? []) as Record<string, unknown>[]) {
    const play = publicPlay(row)
    if (candidates.has(play.id)) continue
    candidates.set(play.id, {
      play,
      href: `/library/${play.id}`,
      source: 'public',
      authorLabel: String(row['author_label'] ?? 'CoachSide Coach'),
    })
  }

  const results = rankPlayFinderCandidates([...candidates.values()], constraints)
  return {
    team: { id: team.id, name: team.name },
    constraints,
    appliedFilters: playFinderFilterLabels(constraints),
    candidatesChecked: candidates.size,
    results,
    summary: results.length
      ? `${results.length} real play(s) matched the required filters for ${team.name}.`
      : `No authorized plays matched every required filter for ${team.name}.`,
  }
}
