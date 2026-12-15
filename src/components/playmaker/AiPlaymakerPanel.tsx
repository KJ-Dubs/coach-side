import { Sparkles } from "lucide-react";
import { useMemo, useState } from "react";
import { BubbleButton, InfoPanel, Panel, Pill, TextInput } from "@/components/Bubbles";
import { openAiAssistant } from "@/lib/aiAssistant";
import {
  GLOSSARY,
  TERM_CATEGORY_LABEL,
  matchTerms,
  searchGlossary,
  type GlossaryTerm,
  type TermCategory,
} from "@/lib/aiPlay/glossary";
import { AI_PLAY_LIMITS } from "@/lib/aiPlay/spec";
import { useCoachExperiencePreferences, useFeatureControls } from "@/lib/useExperience";

const EXAMPLES = [
  "I want a 5 out offense set that executes a corner 3 point shot by utilizing horns action",
  "Box BLOB against a 2-3 zone for a corner three",
  "Stagger screens for a shooter to get a wing three",
  "4-out 1-in pick and roll with the roller finishing at the rim",
];

const CATEGORIES = Object.keys(TERM_CATEGORY_LABEL) as TermCategory[];

/**
 * "Generate with AI" on Create a Play. It hands the coach's description to
 * the CoachSide AI Assistant, which draws a real, editable Playmaker draft
 * for review; nothing is saved from here.
 */
export function AiPlaymakerPanel({ teamId }: { teamId: string | null }) {
  const controls = useFeatureControls(teamId);
  const experience = useCoachExperiencePreferences();
  const [prompt, setPrompt] = useState("");
  const [glossaryOpen, setGlossaryOpen] = useState(false);
  const understood = useMemo(() => matchTerms(prompt), [prompt]);

  if (!controls.isEnabled("ai_playmaker") || experience.preferences.hiddenFeatureKeys.includes("ai_playmaker")) return null;

  const ready = prompt.trim().length >= 8;
  const generate = () => {
    if (!ready) return;
    openAiAssistant(`Create a play: ${prompt.trim().slice(0, AI_PLAY_LIMITS.maxRequestChars)}`, teamId);
  };

  return (
    <Panel className="flex flex-col gap-3" data-testid="ai-playmaker">
      <div className="text-center">
        <h2 className="flex items-center justify-center gap-2 text-2xl font-black leading-tight text-foreground">
          <Sparkles className="h-5 w-5 text-flame" aria-hidden /> AI Playmaker
        </h2>
        <p className="mt-1 text-sm font-semibold text-muted-foreground">
          Describe the play in basketball terms. CoachSide AI draws an animated draft you can edit.
        </p>
      </div>
      <label className="flex flex-col gap-1.5">
        <span className="self-start rounded-full border border-border bg-surface-2/70 px-3 py-1 text-xs font-black text-foreground">
          Describe your play
        </span>
        <textarea
          value={prompt}
          maxLength={AI_PLAY_LIMITS.maxRequestChars}
          rows={3}
          onChange={(e) => setPrompt(e.target.value)}
          placeholder="e.g. 5-out set that gets a corner 3 using horns action"
          className="w-full rounded-2xl border border-input bg-surface-2/70 px-4 py-2.5 text-base font-semibold text-foreground outline-none placeholder:text-muted-foreground focus:border-grape"
        />
      </label>
      {understood.length ? (
        <div className="flex flex-wrap items-center gap-1.5" aria-label="Terms CoachSide recognizes">
          <Pill tone="muted">Recognized</Pill>
          {understood.map((t) => (
            <span key={t.id} title={t.definition}>
              <Pill tone="grape">{t.name}</Pill>
            </span>
          ))}
        </div>
      ) : null}
      <BubbleButton tone="flame" size="lg" disabled={!ready} onClick={generate}>
        <Sparkles className="h-4 w-4" aria-hidden /> Generate with AI
      </BubbleButton>
      <InfoPanel className="text-sm">
        The draft opens in the CoachSide AI chat. Play it, refine it, then save it as a new play. Nothing is saved until you confirm.
      </InfoPanel>
      <div className="flex flex-col gap-1.5">
        <span className="self-start rounded-full border border-border bg-surface-2/70 px-3 py-1 text-xs font-black text-foreground">
          Try an example
        </span>
        {EXAMPLES.map((e) => (
          <button
            key={e}
            type="button"
            onClick={() => setPrompt(e)}
            className="min-h-11 rounded-2xl border border-grape/40 bg-grape/10 px-3 py-2 text-left text-sm font-bold text-foreground hover:bg-grape/20"
          >
            {e}
          </button>
        ))}
      </div>
      <BubbleButton tone="neutral" aria-expanded={glossaryOpen} onClick={() => setGlossaryOpen((v) => !v)}>
        {glossaryOpen ? "Hide basketball glossary" : `Basketball glossary · ${GLOSSARY.length} terms`}
      </BubbleButton>
      {glossaryOpen ? <GlossaryBrowser onUse={setPrompt} /> : null}
    </Panel>
  );
}

function GlossaryBrowser({ onUse }: { onUse: (example: string) => void }) {
  const [query, setQuery] = useState("");
  const [category, setCategory] = useState<TermCategory | null>(null);
  const [openId, setOpenId] = useState<string | null>(null);
  const results = useMemo(() => searchGlossary(query, category), [query, category]);
  return (
    <div className="flex flex-col gap-2" data-testid="ai-glossary">
      <TextInput
        value={query}
        onChange={(e) => setQuery(e.target.value)}
        placeholder="Search terms: horns, DHO, stagger…"
        aria-label="Search the basketball glossary"
      />
      <div className="flex flex-wrap gap-1.5">
        <BubbleButton size="sm" tone={category === null ? "grape" : "neutral"} onClick={() => setCategory(null)}>
          All
        </BubbleButton>
        {CATEGORIES.map((c) => (
          <BubbleButton key={c} size="sm" tone={category === c ? "grape" : "neutral"} onClick={() => setCategory(c)}>
            {TERM_CATEGORY_LABEL[c]}
          </BubbleButton>
        ))}
      </div>
      <Pill tone="muted" className="self-start">
        {results.length} {results.length === 1 ? "term" : "terms"}
      </Pill>
      <ul className="flex max-h-[26rem] flex-col gap-1.5 overflow-y-auto pr-1">
        {results.map((t) => (
          <GlossaryRow key={t.id} term={t} open={openId === t.id} onToggle={() => setOpenId(openId === t.id ? null : t.id)} onUse={onUse} />
        ))}
      </ul>
    </div>
  );
}

function GlossaryRow({ term, open, onToggle, onUse }: { term: GlossaryTerm; open: boolean; onToggle: () => void; onUse: (example: string) => void }) {
  return (
    <li className="rounded-2xl border border-border/70 bg-surface-2/60">
      <button type="button" onClick={onToggle} aria-expanded={open} className="flex min-h-11 w-full items-center justify-between gap-2 px-3 py-2 text-left">
        <span className="min-w-0 text-sm font-black text-foreground">{term.name}</span>
        <span className="shrink-0 text-[11px] font-bold text-muted-foreground">{TERM_CATEGORY_LABEL[term.category]}</span>
      </button>
      {open ? (
        <div className="flex flex-col gap-1.5 border-t border-border/60 px-3 py-2 text-sm font-semibold text-foreground">
          <p>{term.definition}</p>
          {term.needs ? <p><span className="font-black text-flame">Spacing: </span>{term.needs}</p> : null}
          {term.how ? <p><span className="font-black text-flame">How it runs: </span>{term.how}</p> : null}
          {term.counters ? <p><span className="font-black text-flame">Counters: </span>{term.counters}</p> : null}
          {term.aliases.length ? <p className="text-xs text-muted-foreground">Also called: {term.aliases.slice(0, 6).join(", ")}</p> : null}
          {term.example ? (
            <BubbleButton size="sm" tone="grape" className="self-start" onClick={() => onUse(term.example!)}>
              Use example: “{term.example}”
            </BubbleButton>
          ) : null}
        </div>
      ) : null}
    </li>
  );
}
