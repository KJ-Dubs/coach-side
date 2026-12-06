import { createFileRoute, Link } from "@tanstack/react-router";
import { queryOptions, useSuspenseQuery } from "@tanstack/react-query";
import { z } from "zod";
import { BubbleButton, InfoPanel, Label, Panel, Pill } from "@/components/Bubbles";
import { PlayCanvas } from "@/components/court/PlayCanvas";
import { PlayPresenter } from "@/components/court/PlayPresenter";
import { playCamera } from "@/lib/playCamera";
import { getPublicFolder } from "@/lib/folderShare.functions";

const searchSchema = z.object({ item: z.string().uuid().optional(), page: z.number().int().min(0).max(41666).optional() });
const folderQuery = (token: string, search: z.infer<typeof searchSchema>) => queryOptions({
  queryKey: ["public-folder", token, search.item ?? "", search.page ?? 0],
  queryFn: () => getPublicFolder({ data: { token, offset: (search.page ?? 0) * 24, ...(search.item ? { item: search.item } : {}) } }),
  staleTime: 0, gcTime: 0, refetchInterval: 10000,
});

export const Route = createFileRoute("/folder-share/$token")({
  staticData: { sitemap: false },
  validateSearch: (search) => searchSchema.parse(search),
  loaderDeps: ({ search }) => search,
  loader: ({ context, params, deps }) => context.queryClient.fetchQuery(folderQuery(params.token, deps)),
  head: ({ loaderData }) => {
    const title = loaderData ? `${loaderData.name} — Shared Playbook | CoachSide` : "Shared Playbook Folder | CoachSide";
    const description = "A read-only basketball playbook folder shared through CoachSide.";
    return { meta: [
      { title }, { name: "description", content: description },
      { property: "og:title", content: title }, { property: "og:description", content: description },
      { property: "og:type", content: "website" }, { name: "twitter:card", content: "summary" },
      { name: "robots", content: "noindex, nofollow" }, { name: "referrer", content: "no-referrer" },
    ] };
  },
  staleTime: 0,
  component: SharedFolder,
});

function SharedFolder() {
  const { token } = Route.useParams();
  const search = Route.useSearch();
  const { data: folder } = useSuspenseQuery(folderQuery(token, search));
  if (!folder) return <main className="mx-auto flex min-h-screen max-w-xl items-center justify-center p-3">
    <Panel className="text-center"><Pill tone="grape">CoachSide</Pill><Label>This folder link is no longer active, or this play has been removed.</Label></Panel>
  </main>;
  const item = search.item ? folder.items[0] : null;
  const page = search.page ?? 0;
  return <main className="mx-auto flex w-full min-w-0 max-w-5xl flex-col gap-3 p-2 sm:p-4">
    <header className="flex min-w-0 flex-wrap items-center gap-2 rounded-2xl border border-grape/50 bg-surface p-3">
      <Pill tone="grape">CoachSide</Pill>
      <h1 className="min-w-0 break-words rounded-xl border border-border bg-surface-2 px-3 py-2 text-xl font-black">{folder.name}</h1>
      <Pill tone="muted">{folder.count} {folder.count === 1 ? "play" : "plays"}</Pill>
      <Pill tone="muted">Read only</Pill>
      {search.item ? <Link to="/folder-share/$token" params={{ token }} search={{ page }} className="ml-auto"><BubbleButton size="sm" tone="grape">← Back to folder</BubbleButton></Link> : null}
    </header>
    {item ? <PlayPresenter key={item.key} play={item.play} frames={item.frames} compact headerAction={
      <Link to="/folder-share/$token" params={{ token }} search={{ page }}><BubbleButton size="sm" tone="neutral">← Folder</BubbleButton></Link>
    } /> : <>
      <div className="grid min-w-0 grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
        {folder.items.map((entry) => <Link key={entry.key} to="/folder-share/$token" params={{ token }} search={{ item: entry.key, page }}
          className="flex min-w-0 flex-col gap-2 rounded-2xl border border-border bg-surface p-2 transition hover:border-grape focus-visible:outline focus-visible:outline-ring">
          <div className="pointer-events-none overflow-hidden rounded-xl">
            <PlayCanvas frame={entry.frames[0]} flip={entry.play.attack_basket === "left"} zoom={playCamera(entry.frames, entry.play.attack_basket === "left", null)} />
          </div>
          <span className="break-words rounded-xl border border-border bg-surface-2 px-3 py-2 font-black">{entry.play.name}</span>
          <div className="flex flex-wrap gap-2"><Pill tone="muted">{entry.play.category}</Pill><Pill tone="flame">▶ Play animation</Pill></div>
        </Link>)}
      </div>
      {!folder.count ? <InfoPanel>No plays in this folder yet.</InfoPanel> : null}
      {folder.count > 24 ? <nav className="flex items-center justify-center gap-2 rounded-xl border border-border bg-surface-2 p-2">
        {page > 0 ? <Link to="/folder-share/$token" params={{ token }} search={{ page: page - 1 }}><BubbleButton size="sm">Previous</BubbleButton></Link> : null}
        <Pill tone="muted">{page + 1} / {Math.ceil(folder.count / 24)}</Pill>
        {(page + 1) * 24 < folder.count ? <Link to="/folder-share/$token" params={{ token }} search={{ page: page + 1 }}><BubbleButton size="sm">Next</BubbleButton></Link> : null}
      </nav> : null}
    </>}
  </main>;
}