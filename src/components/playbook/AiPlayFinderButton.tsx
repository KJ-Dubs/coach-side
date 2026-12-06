import { Sparkles } from 'lucide-react'
import { BubbleButton } from '@/components/Bubbles'
import { openAiAssistant } from '@/lib/aiAssistant'
import { useCoachExperiencePreferences, useFeatureControls } from '@/lib/useExperience'

export function AiPlayFinderButton({ query, teamId }: { query: string; teamId?: string | null }) {
  const controls = useFeatureControls(teamId)
  const experience = useCoachExperiencePreferences()
  if (!controls.isEnabled('ai_play_search') || experience.preferences.hiddenFeatureKeys.includes('ai_play_search')) return null
  const prompt = query.trim()
    ? `Find real plays in my authorized CoachSide plays for this request: ${query.trim()}. Treat defense, time and outcome requirements as must-have filters, rank the results, explain the matches, and give playable links.`
    : 'Help me find a real play from my authorized CoachSide plays. Ask what I need, then use structured must-have filters and playable links.'
  return (
    <BubbleButton size="sm" tone="grape" onClick={() => openAiAssistant(prompt, teamId)} title="Uses the native assistant; existing search stays available">
      <Sparkles className="h-4 w-4" aria-hidden /> AI Play Finder
    </BubbleButton>
  )
}
