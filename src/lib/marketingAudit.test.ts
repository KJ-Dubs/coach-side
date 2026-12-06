import { describe, expect, it } from "vitest";
import { FOUNDER, HOME_FAQS, buildHomepageJsonLd } from "./marketingData";
import { teamThemeEnabled } from "./teamTheme";
import { CoachTestimonials } from "@/components/marketing/CoachTestimonials";

describe("HeyCatch website audit invariants", () => {
  it("keeps verified founder details without fabricated photo or social links", () => {
    expect(FOUNDER.name).toBe("Kory Johnson");
    expect(FOUNDER.photoUrl).toBeUndefined();
    expect(FOUNDER.linkedinUrl).toBeUndefined();
    expect(FOUNDER.xUrl).toBeUndefined();
  });

  it("renders null for CoachTestimonials when no verified testimonials exist", () => {
    expect(CoachTestimonials({ items: [] })).toBeNull();
  });

  it("emits valid Organization, SoftwareApplication ($0/$6/$15), and FAQPage JSON-LD", () => {
    const schemas = buildHomepageJsonLd();
    expect(schemas).toHaveLength(3);

    const org = schemas[0] as Record<string, unknown>;
    expect(org["@type"]).toBe("Organization");
    expect(org["name"]).toBe("CoachSide");
    expect(org["url"]).toBe("https://coachside.live");

    const app = schemas[1] as { "@type": string; offers: { price: string; priceCurrency: string }[] };
    expect(app["@type"]).toBe("SoftwareApplication");
    const prices = app.offers.map((o) => o.price);
    expect(prices).toContain("0");
    expect(prices).toContain("6");
    expect(prices).toContain("15");
    expect(app.offers.every((o) => o.priceCurrency === "USD")).toBe(true);

    const faq = schemas[2] as { "@type": string; mainEntity: { name: string }[] };
    expect(faq["@type"]).toBe("FAQPage");
    expect(faq.mainEntity).toHaveLength(HOME_FAQS.length);
  });

  it("opts all new public marketing routes out of team accent theming", () => {
    for (const path of ["/about", "/privacy", "/billing", "/compare/elite-hoops", "/compare/icoachbasketball"]) {
      expect(teamThemeEnabled(path)).toBe(false);
    }
  });
});