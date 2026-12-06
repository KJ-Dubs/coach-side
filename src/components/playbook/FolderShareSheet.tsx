import { useEffect, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { Copy, Share2 } from "lucide-react";
import { toast } from "sonner";
import { BubbleButton, InfoPanel, TextInput } from "@/components/Bubbles";
import { Dialog, DialogContent, DialogTitle, DialogDescription } from "@/components/ui/dialog";
import { manageFolderShare } from "@/lib/folderShare.functions";
import type { TeamPlaybookFolder } from "@/lib/data";

export function FolderShareSheet({ folder, open, onOpenChange }: {
  folder: TeamPlaybookFolder; open: boolean; onOpenChange: (open: boolean) => void;
}) {
  const manage = useServerFn(manageFolderShare);
  const qc = useQueryClient();
  const [confirmed, setConfirmed] = useState(false);
  const [canShare, setCanShare] = useState(false);
  useEffect(() => { setCanShare(typeof navigator.share === "function"); }, []);
  useEffect(() => { setConfirmed(false); }, [open, folder.id, folder.visibility]);
  const queryKey = ["folder-external-link", folder.id, folder.visibility];
  const link = useQuery({ queryKey, queryFn: () => manage({ data: { folderId: folder.id, action: "get" } }), enabled: open, staleTime: 0 });
  const mutation = useMutation({
    mutationFn: (action: "create" | "rotate" | "revoke") => manage({ data: { folderId: folder.id, action, confirmCoaches: confirmed } }),
    onSuccess: (token, action) => {
      qc.setQueryData(queryKey, token);
      void qc.invalidateQueries({ queryKey: ["folder-external-link", folder.id] });
      toast.success(action === "revoke" ? "Folder link disabled" : action === "rotate" ? "New link created — the old link no longer works" : "Folder link created");
    },
    onError: (error: Error) => toast.error(error.message),
  });
  const token = !link.isError ? link.data : null;
  const url = token && typeof window !== "undefined" ? `${window.location.origin}/folder-share/${token}` : "";
  const needsConfirmation = folder.visibility === "coaches_only";
  const busy = mutation.isPending || link.isFetching;
  return <Dialog open={open} onOpenChange={onOpenChange}>
    <DialogContent className="max-h-[85dvh] w-[calc(100%-1rem)] overflow-y-auto rounded-2xl border-grape/50 p-4">
      <DialogTitle className="mr-7 break-words rounded-xl border border-border bg-surface-2 p-3">Share Folder · {folder.name}</DialogTitle>
      <DialogDescription className="rounded-xl border border-border bg-surface-2 p-3">
        Anyone holding this link can view every included play and its animation options without signing up. Adding plays makes them visible to existing link holders; saved edits appear too. Private folder descriptions and frame notes are not shared.
      </DialogDescription>
      <InfoPanel className="text-sm">Team visibility stays separate. No external link exists until you create one.</InfoPanel>
      {needsConfirmation ? <label className="flex items-start gap-2 rounded-xl border border-flame/50 bg-flame/10 p-3 text-sm font-bold">
        <input type="checkbox" checked={confirmed} onChange={(e) => setConfirmed(e.target.checked)} className="mt-1 h-4 w-4 shrink-0" />
        I understand this coaches-only folder will be visible to anyone holding the external link.
      </label> : null}
      {link.isError ? <InfoPanel>Could not check this link. <BubbleButton size="sm" onClick={() => void link.refetch()}>Retry</BubbleButton></InfoPanel> : link.isLoading ? <InfoPanel>Checking link…</InfoPanel> : token ? <>
        <TextInput aria-label="Folder share link" value={url} readOnly onFocus={(e) => e.target.select()} />
        <div className="flex flex-wrap gap-2">
          <BubbleButton tone="grape" disabled={busy} onClick={async () => { try { await navigator.clipboard.writeText(url); toast.success("Folder link copied"); } catch { toast.error("Select the link above to copy it"); } }}><Copy className="h-4 w-4" />Copy link</BubbleButton>
          {canShare ? <BubbleButton tone="flame" disabled={busy} onClick={async () => { try { await navigator.share({ title: folder.name, url }); } catch (error) { if (!(error instanceof Error && error.name === "AbortError")) toast.error("Unable to open sharing — copy the link instead"); } }}><Share2 className="h-4 w-4" />Share</BubbleButton> : null}
          <BubbleButton tone="neutral" disabled={busy || (needsConfirmation && !confirmed)} onClick={() => { if (window.confirm("Replace this link? The previous link will stop working.")) mutation.mutate("rotate"); }}>Regenerate link</BubbleButton>
          <BubbleButton tone="ghost" disabled={busy} onClick={() => mutation.mutate("revoke")}>Disable link</BubbleButton>
        </div>
      </> : <BubbleButton tone="flame" disabled={busy || link.isError || (needsConfirmation && !confirmed)} onClick={() => mutation.mutate("create")}>Create link</BubbleButton>}
    </DialogContent>
  </Dialog>;
}