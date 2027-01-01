# Agent handoff | 2026-12-16

**Scope:** Connect the website, release checklist and historical changes.

**Change:** Added a shared starting point for the next contributor. No booking, roster or release behavior changed.

**Why:** A fallback change is not proof of what a live database returns.

**Evidence:** At main `8e12564`, [#72](https://github.com/philipposk/SalonApp/pull/72) was merged for fallback opening hours; [#70](https://github.com/philipposk/SalonApp/pull/70) was open for raised nail art. Reviewed repository paths and PR state only.

**State:** Documentation review against [main at 8e12564](https://github.com/philipposk/SalonApp/commit/8e12564edd1e0ca8c094c9429f579e889577aaaf). Check the containing PR for merge status. No deployment or live test claimed.

**Lesson:** Record whether the check used demo data or a connected test database.

**Next:** Before the next applicable release, follow the site typecheck and test instructions, then exercise the changed flow with synthetic data. Do not equate fallback behavior with production.
