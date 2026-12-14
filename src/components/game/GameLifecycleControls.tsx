import { useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { BubbleButton, Pill } from "@/components/Bubbles";
import { updateGameLifecycle, type GameLifecycleAction } from "@/lib/data";
import { gameLifecycle, gameType, gameTypeLabel } from "@/lib/gameLifecycle";
import type { GameType } from "@/lib/gameLifecycle";
import type { Game } from "@/lib/types";

export function GameTypeBadge({ game }: { game: Game }) {
  const type = gameType(game);
  if (type === "official") return <Pill tone="grape">Official</Pill>;
  return (
    <Pill tone={type === "scrimmage" ? "flame" : "neutral"} className={type === "test" ? "border-blue/60 bg-blue/20" : ""}>
      {gameTypeLabel(game)}
    </Pill>
  );
}

export function GameLifecycleControls({ game, onChanged }: { game: Game; onChanged?: () => void }) {
  const qc = useQueryClient();
  const [busy, setBusy] = useState(false);
  const lifecycle = gameLifecycle(game);

  const run = async (action: GameLifecycleAction, type?: GameType) => {
    setBusy(true);
    try {
      await updateGameLifecycle(game.id, action, type);
      await Promise.all([
        qc.invalidateQueries({ queryKey: ["games"] }),
        qc.invalidateQueries({ queryKey: ["game", game.id] }),
        qc.invalidateQueries({ queryKey: ["season-bundle"] }),
        qc.invalidateQueries({ queryKey: ["game-share", game.id] }),
      ]);
      toast.success(action === "trash" ? "Game moved to Trash — events preserved" : action === "restore" ? `Game restored as ${game.status === "final" ? "final" : "live"}` : "Game updated");
      onChanged?.();
    } catch (error) {
      toast.error((error as Error).message || "Could not update the game");
    } finally {
      setBusy(false);
    }
  };

  const reclassify = (type: GameType) => {
    if (type === gameType(game)) return;
    if (game.status === "final" && !window.confirm(`Reclassify this finalized game as ${gameTypeLabel({ ...game, game_type: type })}? Season statistics and public sharing will update immediately. Events and scores are preserved.`)) return;
    void run("reclassify", type);
  };

  if (lifecycle === "trashed") {
    return (
      <div className="flex flex-wrap items-center gap-2 rounded-2xl border border-border bg-surface-2/60 p-2">
        <Pill tone="danger">In Trash · {game.status === "final" ? "was final" : "was live"}</Pill>
        <BubbleButton size="sm" tone="grape" disabled={busy} onClick={() => void run("restore")}>Restore previous state</BubbleButton>
      </div>
    );
  }

  return (
    <div className="flex flex-wrap items-center gap-2 rounded-2xl border border-border bg-surface-2/60 p-2">
      <label className="flex items-center gap-2 rounded-full border border-border bg-surface px-2 py-1 text-xs font-bold">
        <span>Game type</span>
        <select
          aria-label={`Game type for ${game.opponent}`}
          className="min-h-9 rounded-md border border-input bg-surface-2 px-2 text-foreground"
          value={gameType(game)}
          disabled={busy}
          onChange={(event) => reclassify(event.target.value as GameType)}
        >
          <option value="official">Official</option>
          <option value="scrimmage">Scrimmage</option>
          <option value="test">Test</option>
        </select>
      </label>
      {lifecycle === "live" ? (
        <BubbleButton size="sm" tone="flame" disabled={busy} onClick={() => void run("finalize")}>Finalize Game</BubbleButton>
      ) : (
        <BubbleButton size="sm" tone="neutral" disabled={busy} onClick={() => {
          if (window.confirm("Reopen this finalized game as live? It will leave official totals until finalized again.")) void run("reopen");
        }}>Reopen as Live</BubbleButton>
      )}
      <BubbleButton size="sm" tone="danger" disabled={busy} onClick={() => {
        if (window.confirm("Move this game to Trash? Events, score, substitutions and calendar links are preserved. You can restore its current live/final state later.")) void run("trash");
      }}>Move to Trash</BubbleButton>
    </div>
  );
}
