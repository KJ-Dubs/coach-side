/**
 * Browser side of the assistant's page awareness. A page calls
 * `useAiPageContext` with the ids and selections it is showing; the
 * assistant reads them only for the route that provided them.
 */
import { useRouterState } from "@tanstack/react-router";
import { useEffect, useSyncExternalStore } from "react";
import { currentContext, type AiContextDisplay, type AiPageContext, type AiPageContextInput } from "@/lib/ai/pageContext";

type Entry = { ctx: AiPageContext; display: AiContextDisplay };
let entry: Entry | null = null;
const listeners = new Set<() => void>();
const emit = () => listeners.forEach((l) => l());
const subscribe = (l: () => void) => {
  listeners.add(l);
  return () => {
    listeners.delete(l);
  };
};

/** Share what this page is showing with the assistant. Cleared when the page unmounts or changes route. */
export function useAiPageContext(input: AiPageContextInput | null, display: AiContextDisplay = {}) {
  const pathname = useRouterState({ select: (s) => s.location.pathname });
  const key = input ? JSON.stringify([input, display]) : "";
  useEffect(() => {
    if (!key) return;
    const [ctx, shown] = JSON.parse(key) as [AiPageContextInput, AiContextDisplay];
    const mine: Entry = { ctx: { ...ctx, path: pathname }, display: shown };
    entry = mine;
    emit();
    return () => {
      if (entry === mine) {
        entry = null;
        emit();
      }
    };
  }, [key, pathname]);
}

/** The context for the route on screen now, plus chip-only names. */
export function useCurrentAiPageContext(): Entry {
  const pathname = useRouterState({ select: (s) => s.location.pathname });
  const provided = useSyncExternalStore(subscribe, () => entry, () => null);
  const ctx = currentContext(provided?.ctx ?? null, pathname);
  return { ctx, display: ctx === provided?.ctx ? provided.display : {} };
}

const PREF_KEY = "coachside.ai.page-context";
/** The coach can stop sharing page context; remembered on this device. */
export function readContextPreference(): boolean {
  try {
    return window.localStorage.getItem(PREF_KEY) !== "off";
  } catch {
    return true;
  }
}
export function writeContextPreference(on: boolean) {
  try {
    window.localStorage.setItem(PREF_KEY, on ? "on" : "off");
  } catch {
    /* private mode */
  }
}
