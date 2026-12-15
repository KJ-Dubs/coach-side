import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Link } from "@tanstack/react-router";
import { useMemo, useState } from "react";
import { toast } from "sonner";
import { BubbleButton, InfoPanel, Pill, SelectInput, TextInput } from "@/components/Bubbles";
import { PlayPresenter } from "@/components/court/PlayPresenter";
import { supabase } from "@/integrations/supabase/client";
import type { AiPlayDraft } from "@/lib/aiPlay/compile";
import { glossaryTerm } from "@/lib/aiPlay/glossary";
import { draftFrame, saveDraftAsPlay, withoutDefense } from "@/lib/aiPlay/saveDraft";
import { createPlay, deletePlay, fetchPlaybookFolders, saveFrames, setPlayFolderMembership } from "@/lib/data";

async function playExists(id: string): Promise<boolean> {
  const { data, error } = await supabase.from("plays").select("id").eq("id", id).maybeSingle();
  if (error) throw error;
  return !!data;
}

/**
 * A NEW AI Playmaker draft: the real Playmaker animation, its steps and cues,
 * and an explicit "Save as new play". Nothing is saved until the coach
 * confirms a name and team here.
 */
export function AiPlayDraftCard({
  draft,
  teams,
  defaultTeamId,
  isLatest,
  busy,
  onAsk,
  onCompose,
  onNavigate,
}: {
  draft: AiPlayDraft;
  /** Teams this coach may add plays to. */
  teams: { id: string; name: string; season?: string | null }[];
  defaultTeamId: string | null;
  /** Only the newest draft in the chat can be refined. */
  isLatest: boolean;
  busy: boolean;
  onAsk: (text: string) => void;
  onCompose: (text: string) => void;
  onNavigate: () => void;
}) {
  const qc = useQueryClient();
  const [basket, setBasket] = useState<"left" | "right">(draft.attack_basket);
  const [saving, setSaving] = useState(false);
  const [name, setName] = useState(draft.name);
  const [teamId, setTeamId] = useState(
    defaultTeamId && teams.some((t) => t.id === defaultTeamId) ? defaultTeamId : (teams[0]?.id ?? ""),
  );
  const [folderId, setFolderId] = useState("");
  const [warning, setWarning] = useState<string | null>(null);
  const hasDefense = draft.frame.tokens.some((t) => t.team === "defense");
  const [showDefense, setShowDefense] = useState(true);
  // What the coach sees is what gets saved: hiding the defenders saves an offense-only play.
  const shown = useMemo(() => (showDefense ? draft : withoutDefense(draft)), [draft, showDefense]);

  const saved = useQuery({ queryKey: ["ai-play-saved", draft.id], queryFn: () => playExists(draft.id), staleTime: 60_000 });
  const folders = useQuery({
    queryKey: ["playbook-folders", teamId],
    queryFn: () => fetchPlaybookFolders(teamId),
    enabled: saving && !!teamId,
  });

  const play = useMemo(() => ({ name: draft.name, category: draft.category, attack_basket: basket }), [draft, basket]);
  const frames = useMemo(() => [draftFrame(shown)], [shown]);

  const save = useMutation({
    mutationFn: () =>
      saveDraftAsPlay(
        shown,
        { name, teamId, folderId: folderId || null, attackBasket: basket },
        {
          playExists,
          createPlay,
          saveFrames,
          deletePlay,
          addToFolder: (playId, team, folder) => setPlayFolderMembership(playId, team, folder, true),
        },
      ),
    onSuccess: (r) => {
      qc.setQueryData(["ai-play-saved", draft.id], true);
      void qc.invalidateQueries({ queryKey: ["plays"] });
      void qc.invalidateQueries({ queryKey: ["play-assignments"] });
      setWarning(r.folderWarning);
      setSaving(false);
      toast.success(r.created ? "Saved as a new play" : "This draft is already in your playbook");
    },
    onError: (e: Error) => toast.error(e.message),
  });

  const isSaved = saved.data === true;

  return (
    <div data-testid="ai-play-draft" className="flex w-full flex-col gap-2 rounded-3xl border border-grape/50 bg-surface/80 p-2">
      <div className="flex flex-wrap items-center gap-1.5">
        <Pill tone={isSaved ? "success" : "flame"}>{isSaved ? "Saved to your playbook" : "New draft · not saved"}</Pill>
        {draft.shot ? <Pill tone="grape">{draft.shot.label} · #{draft.shot.player}</Pill> : null}
      </div>
      {draft.interpretation ? <InfoPanel tone="grape" className="text-sm">{draft.interpretation}</InfoPanel> : null}

      <PlayPresenter play={play} frames={frames} compact />
      {hasDefense && showDefense && draft.defenseNote ? <InfoPanel className="text-xs">{draft.defenseNote}</InfoPanel> : null}

      <ol className="flex flex-col gap-1.5" aria-label="Play steps">
        {draft.steps.map((s) => (
          <li key={s.seq} className="rounded-2xl border border-border/70 bg-surface-2/60 px-3 py-2">
            <p className="text-sm font-black text-foreground">
              <span className="mr-1.5 inline-flex h-6 min-w-6 items-center justify-center rounded-full bg-grape/30 px-1.5 text-xs">{s.seq}</span>
              {s.cue}
            </p>
            <p className="mt-0.5 text-xs font-semibold text-muted-foreground">{s.moves.join(" · ")}</p>
          </li>
        ))}
      </ol>

      {draft.terms.length ? (
        <div className="flex flex-wrap gap-1.5">
          {draft.terms.map((t) => (
            <span key={t.id} title={glossaryTerm(t.id)?.definition}>
              <Pill tone="muted">{t.name}</Pill>
            </span>
          ))}
        </div>
      ) : null}

      <div className="flex flex-wrap gap-1.5">
        <BubbleButton size="sm" tone="neutral" onClick={() => setBasket((b) => (b === "right" ? "left" : "right"))}>
          {basket === "right" ? "Attacking right →" : "← Attacking left"}
        </BubbleButton>
        {hasDefense && !isSaved ? (
          <BubbleButton size="sm" tone="neutral" aria-pressed={showDefense} onClick={() => setShowDefense((v) => !v)}>
            {showDefense ? "Hide defenders" : "Show defenders"}
          </BubbleButton>
        ) : null}
        {isLatest ? (
          <>
            <BubbleButton size="sm" tone="neutral" disabled={busy} onClick={() => onAsk("Mirror that play to the other side of the floor.")}>
              Mirror
            </BubbleButton>
            <BubbleButton size="sm" tone="neutral" disabled={busy} onClick={() => onCompose("Change that play: ")}>
              Refine
            </BubbleButton>
            <BubbleButton size="sm" tone="neutral" disabled={busy} onClick={() => onAsk("Give me a different version of that play with the same idea.")}>
              Try another
            </BubbleButton>
          </>
        ) : null}
      </div>

      {isSaved ? (
        <div className="flex flex-col gap-1.5">
          {warning ? <InfoPanel tone="flame" className="text-sm">{warning}</InfoPanel> : null}
          <Link to="/plays/$playId" params={{ playId: draft.id }} onClick={onNavigate}>
            <BubbleButton tone="flame" className="w-full">Open in Playmaker</BubbleButton>
          </Link>
        </div>
      ) : saving ? (
        <div className="flex flex-col gap-2 rounded-2xl border border-flame/50 bg-surface-2/60 p-2">
          <label className="flex flex-col gap-1 text-xs font-black text-foreground">
            Play name
            <TextInput value={name} maxLength={80} onChange={(e) => setName(e.target.value)} />
          </label>
          <label className="flex flex-col gap-1 text-xs font-black text-foreground">
            Save to team
            <SelectInput value={teamId} onChange={(e) => { setTeamId(e.target.value); setFolderId(""); }}>
              {teams.map((t) => (
                <option key={t.id} value={t.id}>{t.name}{t.season ? ` · ${t.season}` : ""}</option>
              ))}
            </SelectInput>
          </label>
          <label className="flex flex-col gap-1 text-xs font-black text-foreground">
            Folder (optional)
            <SelectInput value={folderId} onChange={(e) => setFolderId(e.target.value)} disabled={folders.isLoading}>
              <option value="">{folders.isLoading ? "Loading folders…" : "No folder"}</option>
              {(folders.data ?? []).map((f) => (
                <option key={f.id} value={f.id}>{f.name}</option>
              ))}
            </SelectInput>
          </label>
          <InfoPanel className="text-xs">Saves a new play in this team's playbook. It is not published to the Library or shared with players.</InfoPanel>
          <div className="flex flex-wrap gap-1.5">
            <BubbleButton tone="flame" disabled={save.isPending || !name.trim() || !teamId} onClick={() => save.mutate()}>
              {save.isPending ? "Saving…" : "Confirm save"}
            </BubbleButton>
            <BubbleButton tone="ghost" disabled={save.isPending} onClick={() => setSaving(false)}>Cancel</BubbleButton>
          </div>
        </div>
      ) : (
        <BubbleButton tone="flame" disabled={!teams.length || saved.isLoading} onClick={() => setSaving(true)}>
          Save as new play…
        </BubbleButton>
      )}
      {!teams.length ? <InfoPanel className="text-xs">Create a team first to save plays.</InfoPanel> : null}
    </div>
  );
}
