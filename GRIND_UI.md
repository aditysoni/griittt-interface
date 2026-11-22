# Grind home and challenge library

The bottom navigation is Habits, Food, Physical, Grind. Profile stays accessible
through the profile button on Grind (and existing profile controls elsewhere).
The profile route remains available, but has no fifth tab.

Grind uses real challenge progress for the editorial days count. Active challenges appear in horizontally swipeable cards. With multiple joined
challenges, the Swipe for other challenges button also advances the cards and
shows the current position. The diagonal arrow beside the title opens the
existing detail sheet. Log today opens Habits/Food/Physical according to the
challenge's verification source; it never awards completion by itself. View
challenges opens `/challenge-library`, containing active, available and completed
challenges, category filters and the existing create/join/detail flows.

Around GRITTT uses `/api/grind/feed`. It starts empty until genuine shared events
exist. No mock posts or inferred locations are injected. Fourteen-point rows,
small timestamps and quiet separators keep the list compact. Community aggregate
dates use the server's UTC convention; occurrence date and publication time remain
separate so historical milestones are not presented as having just happened.

The feed polls every 30 seconds while focused and foregrounded. Requests cancel
on blur/background/token changes. At the top, the latest page replaces the list.
While reading lower down, updated totals replace existing entries in place, known
withdrawn head entries are removed, and new rows wait behind a floating New wins
button. Cursor pagination deduplicates IDs. Errors retain already loaded content;
404 displays a server-update message and subsequent polls recover automatically.

Community sharing opens the backend consent controls. Both options start off.
Enabling milestone suggestions never publishes a post. Users must preview and
approve the exact server text. Withdrawing a post and switching off sharing are
supported. The header microphone opens Food/Physical choices and reuses the
existing recording disclosure, permissions, review, and save flow.

No native dependency changes or additional iOS permissions. The live backend must
include the Grind migration/endpoints (server 1.2.0). Location onboarding remains
future work; feed text is displayed exactly as returned by the server.

Validation: `node --test tests/grind.cjs`, `npx tsc --noEmit`, and an Expo iOS export.
The tests cover cursor encoding, API authentication, exact-text sharing, withdrawal,
request cancellation, duplicate merging, stable polling updates and occurrence dates.
