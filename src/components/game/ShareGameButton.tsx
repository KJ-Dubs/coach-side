import { useEffect, useRef, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { BubbleButton, Pill } from "@/components/Bubbles";
import { Switch } from "@/components/ui/switch";

const urlFor = (token: string) => `${window.location.origin}/game-report/${token}`;

/** Coach-only share control for a completed game. Server enforces coach + final. */
export function ShareGameButton({ gameId, size = "sm" }: { gameId: string; size?: "sm" | "md" | "lg" }) {
  const qc = useQueryClient();
  const key = ["game-share", gameId];
  const q = useQuery({
    queryKey: key,
    queryFn: async () => {
      const { data, error } = await supabase.from("game_share_links").select("token,include_season_stats,include_scrimmages").eq("game_id", gameId).maybeSingle();
      if (error) throw error;
      return data;
    },
  });
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!open) return;
    const h = (e: PointerEvent) => {
      if (ref.current && !ref.current.contains(e.target as Node)) setOpen(false);
    };
    document.addEventListener("pointerdown", h);
    return () => document.removeEventListener("pointerdown", h);
  }, [open]);

  const act = async (action: "ensure" | "rotate" | "revoke") => {
    setBusy(true);
    try {
      const { data, error } = await supabase.rpc("set_game_share", { _game: gameId, _action: action });
      if (error) throw error;
      const token = (data as string | null) ?? null;
      await qc.invalidateQueries({ queryKey: key });
      return token;
    } catch {
      toast.error("Couldn't update the share link");
      return null;
    } finally {
      setBusy(false);
    }
  };

  const copy = async (token: string) => {
    const url = urlFor(token);
    try {
      await navigator.clipboard.writeText(url);
      toast.success("Game report link copied");
    } catch {
      toast.message(url);
    }
  };

  const share = async () => {
    const token = q.data?.token ?? (await act("ensure"));
    if (!token) return;
    await copy(token);
    if (typeof navigator.share === "function" && window.matchMedia("(pointer: coarse)").matches) {
      navigator.share({ title: "Game Report — CoachSide", url: urlFor(token) }).catch(() => {});
    }
  };

  const setSeason = async (include: boolean) => {
    if (include && !window.confirm("Anyone holding this link will be able to view this team's season game-by-game statistics. Individual player history is not included. Include Season Statistics?")) return;
    setBusy(true);
    try {
      const { error } = await supabase.rpc("set_game_share_season", { _game: gameId, _include: include });
      if (error) throw error;
      await qc.invalidateQueries({ queryKey: key });
      toast.success(include ? "Team season statistics included" : "Season statistics hidden");
    } catch { toast.error("Couldn't change season sharing"); } finally { setBusy(false); }
  };

  const setScrimmages = async (include: boolean) => {
    if (include && !window.confirm("Include finalized scrimmages in this link's public team season totals? Test games are never included.")) return;
    setBusy(true);
    try {
      const { error } = await supabase.rpc("set_game_share_scrimmages", { _game: gameId, _include: include });
      if (error) throw error;
      await qc.invalidateQueries({ queryKey: key });
      toast.success(include ? "Finalized scrimmages included" : "Scrimmages excluded");
    } catch { toast.error("Couldn't change scrimmage sharing"); } finally { setBusy(false); }
  };

  return (
    <div ref={ref} className="relative inline-flex max-w-full flex-wrap items-center justify-center gap-1.5">
      <BubbleButton size={size} tone="grape" disabled={busy} onClick={() => void share()}>
        Share Game
      </BubbleButton>
      {q.data ? (
        <>
          <Pill tone="success">Link on</Pill>
          <BubbleButton size="sm" tone="neutral" aria-label="Share link options" className="min-h-11 min-w-11" onClick={() => setOpen((o) => !o)}>
            •••
          </BubbleButton>
        </>
      ) : null}
      {q.data ? <div className="flex flex-wrap items-center gap-2 rounded-xl border border-border bg-surface-2 px-3 py-2">
        <label htmlFor={`season-share-${gameId}`} className="text-xs font-bold">Include Season Statistics</label>
        <Switch id={`season-share-${gameId}`} checked={q.data.include_season_stats} disabled={busy} onCheckedChange={v => void setSeason(v)} />
        <label htmlFor={`scrimmage-share-${gameId}`} className="text-xs font-bold">Include Scrimmages</label>
        <Switch id={`scrimmage-share-${gameId}`} checked={q.data.include_scrimmages} disabled={busy} onCheckedChange={v => void setScrimmages(v)} />
      </div> : null}
      {open && q.data ? (
        <div className="absolute right-0 top-full z-30 mt-1 flex w-64 max-w-[90vw] flex-col gap-1 rounded-2xl border border-border bg-surface p-1.5 shadow-lg">
          <Pill tone="muted">Season sharing: {q.data.include_season_stats ? "On · anyone with link" : "Off · game only"}</Pill>
          <p className="rounded-xl border border-border p-2 text-xs">Season sharing exposes team game-by-game totals to anyone holding the link. Individual season history stays private.</p>
          <BubbleButton size="sm" tone="neutral" onClick={() => { const token = q.data?.token; if (!token) return; setOpen(false); void copy(token); }}>Copy link</BubbleButton>
          <BubbleButton size="sm" tone="neutral" onClick={() => { const token = q.data?.token; if (!token) return; setOpen(false); window.open(urlFor(token), "_blank", "noopener"); }}>Open shared report</BubbleButton>
          <BubbleButton size="sm" tone="neutral" disabled={busy} onClick={async () => { setOpen(false); const t = await act("rotate"); if (t) { await copy(t); toast.success("Old link turned off"); } }}>Replace link</BubbleButton>
          <BubbleButton size="sm" tone="flame" disabled={busy} onClick={async () => { setOpen(false); if (!confirm("Turn off sharing? The current link will stop working.")) return; await act("revoke"); toast.success("Sharing turned off"); }}>Turn off sharing</BubbleButton>
        </div>
      ) : null}
    </div>
  );
}
