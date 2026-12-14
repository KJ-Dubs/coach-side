# HeyCatch Website Audit Implementation Roadmap

- [x] Quick Win 3: Live public Library play count server function (`getPublicLibraryStats`)
- [x] Quick Win 2: Reusable `CoachTestimonials` component (empty/unrendered until real quotes exist)
- [x] Quick Win 1 + 4 + 5 + 6 + 7 + D5.4: Update Homepage (`index.tsx`, `Landing.tsx`, lazy below-the-fold sections) with coach-naming hero, live play count chip, trust lines, "Sound familiar?" pain section, Founder block, Homepage FAQ, and Organization/SoftwareApplication/FAQPage JSON-LD
- [x] Quarter 1 + Quick Win 1 + Quick Win 4: Public `/about`, `/privacy`, and `/billing` pages + nav/footer links + `teamThemeEnabled` opt-out
- [x] Quarter 3: Public `/compare/elite-hoops` and `/compare/icoachbasketball` pages with FAQPage JSON-LD and footer links
- [x] Quarter 2 + Validation: 375px mobile audit & fixes, tests, typecheck/build check, sitemap verification, and git commit

# Square Team B Checkout Retry Fix

- [x] Reproduce wrong-team retry blocking with focused regression tests before patching
- [x] Add durable team-scoped checkout attempt provenance and safe reconciliation
- [x] Pin checkout return/restore to the authorized target team and reset stale UI state
- [x] Run targeted/full tests, typecheck and build; commit without publishing
