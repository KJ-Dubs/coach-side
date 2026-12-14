import { createFileRoute } from "@tanstack/react-router";
import { TestGameTracker } from "@/components/game/TestGameTracker";

export const Route = createFileRoute("/_authenticated/games/test")({
  staticData: { sitemap: false },
  head: () => ({
    meta: [
      { title: "Local Test Mode — CoachSide" },
      { name: "description", content: "Practice the complete GameDay stat tracker with generic players and an isolated local session." },
      { property: "og:title", content: "Local Test Mode — CoachSide" },
      { property: "og:description", content: "Practice GameDay without changing a real team or game." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  component: TestGameTracker,
});
