import { Pill } from "@/components/Bubbles";

export type CoachTestimonial = {
  id: string;
  quote: string;
  name: string;
  role: string;
  team: string;
  outcome: string;
  photoUrl?: string;
};

/**
 * Reusable section for 3-5 verified coach testimonials.
 * Never renders fabricated quotes: returns null when empty.
 */
export function CoachTestimonials({ items }: { items: CoachTestimonial[] }) {
  if (items.length === 0) return null;

  return (
    <section
      aria-labelledby="testimonials-title"
      className="rounded-[2rem] border-2 border-border/70 bg-surface/80 p-5 shadow-xl shadow-background/40 sm:p-8"
    >
      <div className="flex flex-col gap-2">
        <Pill tone="grape" className="self-start">
          From coaches
        </Pill>
        <h2 id="testimonials-title" className="text-3xl font-black leading-tight text-foreground sm:text-4xl">
          What coaches say after moving their team to CoachSide.
        </h2>
      </div>
      <div className="mt-5 grid gap-4 md:grid-cols-3">
        {items.slice(0, 5).map((item) => (
          <figure
            key={item.id}
            className="flex flex-col justify-between gap-4 rounded-3xl border border-border/70 bg-surface-2/60 p-5"
          >
            <blockquote className="text-sm font-semibold leading-relaxed text-foreground">
              “{item.quote}”
            </blockquote>
            <figcaption className="flex flex-col gap-2 border-t border-border/60 pt-3">
              <span className="self-start rounded-full bg-grape/15 px-2.5 py-0.5 text-xs font-bold text-foreground">
                {item.outcome}
              </span>
              <div className="flex items-center gap-3">
                {item.photoUrl ? (
                  <img
                    src={item.photoUrl}
                    alt={item.name}
                    loading="lazy"
                    decoding="async"
                    className="h-10 w-10 shrink-0 rounded-full border border-border object-cover"
                  />
                ) : null}
                <div className="min-w-0">
                  <div className="truncate text-sm font-black text-foreground">{item.name}</div>
                  <div className="truncate text-xs font-semibold text-muted-foreground">
                    {item.role} · {item.team}
                  </div>
                </div>
              </div>
            </figcaption>
          </figure>
        ))}
      </div>
    </section>
  );
}