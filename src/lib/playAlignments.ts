import { supabase } from '@/integrations/supabase/client'
import type { PlayToken } from './types'
import type { AlignmentToken } from './playmakerShortcuts'

export type SavedPlayAlignment = {
  id: string
  name: string
  tokens: AlignmentToken[]
  updated_at: string
}

export async function fetchPlayAlignments(): Promise<SavedPlayAlignment[]> {
  const { data, error } = await supabase
    .from('coach_play_alignments')
    .select('id, name, tokens, updated_at')
    .order('updated_at', { ascending: false })
    .limit(30)
  if (error) throw error
  return (data ?? []).map((row) => ({ ...row, tokens: row.tokens as unknown as AlignmentToken[] }))
}

export async function savePlayAlignment(name: string, tokens: PlayToken[]): Promise<void> {
  const { data: auth, error: authError } = await supabase.auth.getUser()
  if (authError || !auth.user) throw new Error('Sign in to save an alignment')
  const cleanName = name.trim()
  if (!cleanName || cleanName.length > 60) throw new Error('Use an alignment name up to 60 characters')
  const cleanTokens = tokens.slice(0, 40).map((token) => ({
    label: token.label,
    x: token.x,
    y: token.y,
    ball: token.ball,
    team: token.team ?? 'offense',
  }))
  const { error } = await supabase.from('coach_play_alignments').insert({
    user_id: auth.user.id,
    name: cleanName,
    tokens: cleanTokens,
    updated_at: new Date().toISOString(),
  })
  if (error) throw error
}

export async function deletePlayAlignment(id: string): Promise<void> {
  const { error } = await supabase.from('coach_play_alignments').delete().eq('id', id)
  if (error) throw error
}
