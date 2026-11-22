# Minimal dashboard

The profile destination now contains exactly three main entry cards: Hawk Eye,
Your Direction (chosen goal and recorded behaviour), and Your Patterns. Opening
any card shows the same three domain tabs: Habits, Physical and Health. Food and
sleep are under Health; movement, workouts and steps are under Physical. Points
are grouped observations, not a new points currency. Existing score averages are
labelled separately in domain details; there is no combined dashboard score.

The overview and direction cover seven days; patterns cover 30 days. The server
computes factual observations and simple recurring logging/distribution patterns,
not inferred medical outcomes or causal connections. The goal editor saves a
private dashboard-specific direction and optional domain focus. It leaves existing
onboarding goals and plans unchanged. Goal editing occurs inside the same detail
sheet to avoid stacking dismissal/presentation transitions.

The prior detailed dashboard, charts, Hawk Eye, Mirror, Apple Health connection,
macro/step goals and settings remain accessible at `/dashboard-details`. Existing
API routes are retained. The new dashboard only reads the additive `/api/dashboard`
routes; a not-yet-deployed backend gets an explicit update/retry state and a link
to the detailed view, rather than fabricated zero data. No Health permissions are
requested simply by opening the new overview.

The four bottom tabs remain Habits, Food, Physical and Grind. The top-left profile
button on Grind opens this dashboard. No additional navigation tab is added.
