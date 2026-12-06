import { COMPLETE_NAME, COMPLETE_PRICE, MODULES } from "@/lib/entitlements";

export const SUPPORT_EMAIL = "support@coachside.live";

export type FounderProfile = {
  name: string;
  role: string;
  photoUrl?: string;
  linkedinUrl?: string;
  xUrl?: string;
};

/**
 * Verified founder details. Optional photo/social URLs stay omitted until
 * Kory provides real assets — never show fabricated links or placeholder art.
 */
export const FOUNDER: FounderProfile = {
  name: "Kory Johnson",
  role: "High-school basketball coach & CoachSide founder",
};

export type FaqItem = {
  question: string;
  answer: string;
};

export const HOME_FAQS: FaqItem[] = [
  {
    question: "Can I use CoachSide for free?",
    answer:
      "Yes. Free Core includes Play Maker basics, Coach's Board, score-only GameDay, Drill Maker, Practice Planner, team roster, player QR onboarding, basic Locker Room, basic schedule viewing and browsing the public Play Library. No credit card is required.",
  },
  {
    question: "What does Complete include?",
    answer: `${COMPLETE_NAME} is $${COMPLETE_PRICE}/month per team and includes all three paid modules — ${MODULES.playbook_plus.name}, ${MODULES.team_hub_plus.name} and ${MODULES.gameday_plus.name} — plus the CoachSide AI Assistant on one monthly team charge ($3/month off buying all three separately).`,
  },
  {
    question: "Is CoachSide for one team or a whole athletic department?",
    answer:
      "CoachSide is built for an individual youth, school, club, volunteer or high-school coach running a team, priced per team. It is not built as an enterprise athletic-department or league administration platform.",
  },
  {
    question: "Can players see the team Playbook?",
    answer:
      "Yes. Players join your team's Locker Room using a QR code or invite link and can view shared play folders and review plays assigned by their coach on their own phones.",
  },
  {
    question: "Does CoachSide work on phones and iPads?",
    answer:
      "Yes. CoachSide runs in the browser and installs to the home screen on phones, tablets and laptops, so you can draw plays on an iPad, track live stats courtside and message your team from your phone.",
  },
];

export function buildFaqJsonLd(faqs: FaqItem[]) {
  return {
    "@context": "https://schema.org",
    "@type": "FAQPage",
    mainEntity: faqs.map((item) => ({
      "@type": "Question",
      name: item.question,
      acceptedAnswer: {
        "@type": "Answer",
        text: item.answer,
      },
    })),
  };
}

export function buildHomepageJsonLd() {
  const organization = {
    "@context": "https://schema.org",
    "@type": "Organization",
    name: "CoachSide",
    url: "https://coachside.live",
    logo: "https://coachside.live/icons/icon-512.png",
    founder: {
      "@type": "Person",
      name: FOUNDER.name,
      jobTitle: FOUNDER.role,
    },
  };

  const software = {
    "@context": "https://schema.org",
    "@type": "SoftwareApplication",
    name: "CoachSide",
    applicationCategory: "SportsApplication",
    operatingSystem: "Web, iOS, Android",
    url: "https://coachside.live",
    description:
      "Basketball coaching platform for individual team coaches: animated Play Maker and Playbook, team Locker Room, and tap-the-court GameDay Stats.",
    offers: [
      {
        "@type": "Offer",
        name: "Free Core",
        price: "0",
        priceCurrency: "USD",
        description:
          "Play Maker basics, Coach's Board, score-only GameDay, Drill Maker, Practice Planner, roster and basic schedule.",
      },
      {
        "@type": "Offer",
        name: `${MODULES.playbook_plus.name} (per team, monthly)`,
        price: String(MODULES.playbook_plus.price),
        priceCurrency: "USD",
        description: MODULES.playbook_plus.blurb,
      },
      {
        "@type": "Offer",
        name: `${MODULES.team_hub_plus.name} (per team, monthly)`,
        price: String(MODULES.team_hub_plus.price),
        priceCurrency: "USD",
        description: MODULES.team_hub_plus.blurb,
      },
      {
        "@type": "Offer",
        name: `${MODULES.gameday_plus.name} (per team, monthly)`,
        price: String(MODULES.gameday_plus.price),
        priceCurrency: "USD",
        description: MODULES.gameday_plus.blurb,
      },
      {
        "@type": "Offer",
        name: `${COMPLETE_NAME} (per team, monthly)`,
        price: String(COMPLETE_PRICE),
        priceCurrency: "USD",
        description: `All three paid modules (${MODULES.playbook_plus.name}, ${MODULES.team_hub_plus.name}, ${MODULES.gameday_plus.name}) plus CoachSide AI Assistant.`,
      },
    ],
  };

  return [organization, software, buildFaqJsonLd(HOME_FAQS)];
}