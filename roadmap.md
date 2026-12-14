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

# GameDay Lifecycle and Shooting Analytics

- [x] Add additive game type/trash lifecycle storage, authorization, sharing and offline safeguards
- [x] Add shared eligibility rules and apply them to coach, public, export and AI aggregates
- [x] Add lifecycle actions and isolated local Test Mode to GameDay
- [x] Add shared shooting formulas, 17-zone coordinate mapping and coverage-aware tests
- [x] Add responsive team/player zone heatmaps, filters, rankings and report integrations
- [x] Extend deterministic AI shooting analytics with eligibility and entitlement checks
- [x] Run focused/full tests, typecheck, build and responsive browser verification
- [x] Commit all completed changes without publishing; document any remaining limitations

# Heatmap Refinement (Dec 14)
- [x] Fixed heat colors, no zone/TS dropdowns, tap-to-open zone popup
- [x] Front paint y≥12ft, left/right paint around rim, merged zone outlines
- [x] High-contrast shot markers; tests and 375/390/1280 browser checks

# Stats Overview Shooting Analytics (Dec 14)
- [x] Add the shared 17-zone Shooting Efficiency panel with team/season/player and date scopes
- [x] Make player and multi-player heatmaps explicitly scoped, with no whole-team fallback
- [x] Keep headline records official-only and scrimmages optional for shooting analytics only
- [x] Run scoped regression tests, full tests/typecheck/build and browser verification; commit without publishing

# Canonical 17-Zone Heatmap Replacement

- [x] Audit actual GameDay court geometry, stored near/far coordinates, and report comparison context
- [x] Replace rendering and classification with one non-overlapping normalized 17-region partition
- [x] Add discrepancy reporting, accessible zone selection, and noninteractive volume/shot overlays
- [x] Keep single-game reports current-game-only and reuse comparison UX for broader context
- [x] Test full-court coverage, symmetry, boundaries, labels, near/far examples, overlays, and all selectors
- [x] Run full tests/typecheck/build and mobile/desktop browser geometry verification; commit without publishing

## Remaining follow-ups

- [ ] Add advanced shooting metrics and zone details to the existing legacy PDF layout
- [ ] Extend zone panels to Locker Room and additional profile surfaces; public season currently uses advanced trend metrics rather than a zone heatmap
- [ ] Run optional live RLS integration tests when test database credentials are available (16 tests currently skip)
- [ ] Repeat visual checks on a physical native device; browser checks used a temporary test user with read-only Stats and game-report fixtures
