const API_ORIGIN = process.env.EXPO_PUBLIC_API_BASE ?? 'http://192.168.1.6:3001';
const BASE_URL = `${API_ORIGIN}/api`;

/** A server path ("/api/avatars/…") as a full URL; full URLs pass through. */
export function absoluteUrl(pathOrUrl: string): string {
  return pathOrUrl.startsWith('/') ? `${API_ORIGIN}${pathOrUrl}` : pathOrUrl;
}
/** For things that fetch from the API outside `request` — e.g. an audio player streaming a URL. */
export const API_BASE = BASE_URL;

export type MacroTargets = { calories: number; protein: number; fat: number; carbs: number };

export type User = {
  id: string;
  email: string;
  name: string;
  avatar_url: string | null;
  created_at: string;
  age?: number | null;
  heightCm?: number | null;
  weightKg?: number | null;
  goals?: string[];
  baselineSelfRating?: number | null;
  priorityMode?: 'disc' | 'fuel' | 'phys' | null;
  dailyNudgeTime?: 'morning' | 'midday' | 'evening' | 'before_bed' | null;
  coachingTone?: 'soft' | 'bal' | 'hard' | null;
  notificationsEnabled?: boolean | null;
  onboardingDone?: boolean;
  macroTargets?: MacroTargets | null;
  isPremium?: boolean;
  premiumUntil?: string | null;
};

// ── The Mirror ──────────────────────────────────────────────────────────────
export type MirrorTrait = {
  key: string; name: string; score: number; delta: number; deltaText: string; evidence: string;
};
export type MirrorHorizon = { k: string; label: string; score: number; caption: string };
export type MirrorHero = {
  archetype: string; becoming: string; outlook: 'up' | 'flat' | 'down';
  chips: { momentum: number; consistency: number; streak: number };
};
export type MirrorPayload = {
  state: 'forming' | 'teaser' | 'full';
  updatedAt: string;
  meta?: { narrated: boolean };
  // forming
  forming?: { daysLogged: number; daysNeeded: number; pct: number; streakDays: number; message: string };
  // teaser + full
  hero?: MirrorHero;
  teaserTrait?: MirrorTrait;
  traitCount?: number;
  // full
  windowDays?: number;
  selfScore?: { value: number; deltaVsLastMonth: number; caption: string };
  stats?: {
    streak: { current: number; best: number };
    perfectDays: { count: number; of: number; delta: number };
    bounceBack: { days: number; was: number | null; caption: string } | null;
  };
  traits?: MirrorTrait[];
  consistency?: { offDays: number; days: { date: string; score: number }[] };
  buildControl?: { build: number; control: number };
  projection?: { selected: string; horizons: MirrorHorizon[] };
  risks?: { title: string; body: string; fix: string }[];
  recommendations?: { title: string; impact: string; why: string; action: string }[];
};

export type OnboardingPayload = {
  name?: string;
  age: number;
  heightFt?: number;
  heightIn?: number;
  heightCm?: number;
  weightLbs?: number;
  weightKg?: number;
  goals: string[];
  baselineSelfRating: number;
  priorityMode: 'disc' | 'fuel' | 'phys';
  starterHabits: string[];
  /** Preset challenge titles the user wants to auto-join (e.g. ["Cold shower", "No sugar"]). */
  starterChallenges?: string[];
  dailyNudgeTime: 'morning' | 'midday' | 'evening' | 'before_bed';
  coachingTone: 'soft' | 'bal' | 'hard';
  notificationsEnabled: boolean;
};

export type Task = {
  id: string;
  name: string;
  normalized_name: string;
  score: number;
  days: number[] | null;
  archived_at: string | null;
  start_date: string | null;
  category: string | null;
  tiny_version: string | null;
  why_started: string | null;
  track_count: boolean;
  count_unit: string | null;
  /** Set when the habit belongs to a Plan (it then has its own section on home). */
  plan_id?: string | null;
  created_at: string;
};

export type HabitScore = {
  name: string;
  normalized: string;
  score: number;
  done: boolean;
  streak: number;
};

// Preset control habits (shown as chips when creating a CONTROL habit)
export const CONTROL_PRESETS: { name: string; icon: string; unit: string }[] = [
  { name: 'Cigarettes',         icon: '🚬', unit: 'cigs'    },
  { name: 'Alcohol',            icon: '🍺', unit: 'drinks'  },
  { name: 'Masturbation',       icon: '🔞', unit: 'times'   },
  { name: 'Instagram / Reels',  icon: '📱', unit: 'minutes' },
  { name: 'Gambling',           icon: '🎰', unit: 'sessions'},
  { name: 'Junk Food',          icon: '🍔', unit: 'times'   },
  { name: 'Social Media',       icon: '💬', unit: 'minutes' },
  { name: 'Caffeine',           icon: '☕', unit: 'cups'    },
];

export type StrengthIdentity = {
  totalXP: number;
  levelIndex: number;
  levelName: string;
  nextLevel?: string;
  xpToNext?: number;
  updatedAt: string;
};

export type FuelIdentity = {
  totalXP: number;
  levelIndex: number;
  levelName: string;
  nextLevel?: string;
  xpToNext?: number;
};

export type LeaderboardEntry = {
  userId: string;
  userName: string;
  avatar: string | null;
  score: number;
};

async function request<T>(
  path: string,
  options: RequestInit = {},
  token?: string | null
): Promise<T> {
  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
    ...(token ? { Authorization: `Bearer ${token}` } : {}),
    ...(options.headers as Record<string, string> || {}),
  };

  const url = `${BASE_URL}${path}`;

  // Helpful debug logs when running in development
  // Expo defines global __DEV__ -- keep this small and conditional
  try {
    // eslint-disable-next-line no-undef
    if (typeof __DEV__ !== 'undefined' && __DEV__) {
      // Keep body small to avoid leaking large payloads
      // eslint-disable-next-line no-console
      console.debug('[api] request', options.method || 'GET', url, {
        // Never print the token — dev logs get copied into chats and bug reports.
        headers: { ...headers, ...(headers.Authorization ? { Authorization: 'Bearer …' } : {}) },
        body: options.body
          ? (typeof options.body === 'string'
              ? options.body.replace(/("(?:password|newPassword|currentPassword)"\s*:\s*)"(?:[^"\\]|\\.)*"/g, '$1"…"')
              : '[body]')
          : undefined,
      });
    }
  } catch (e) {
    // ignore logging failures
  }

  const res = await fetch(url, { ...options, headers });

  if (res.status === 204) return null as T;

  // Prefer reading as text so we can provide meaningful errors when server
  // returns non-JSON (e.g., HTML error page, plain text, etc.). Then try to
  // parse JSON; if that fails include the raw text in the thrown error.
  const text = await res.text().catch(() => '');
  let data: any = null;
  if (text) {
    try {
      data = JSON.parse(text);
    } catch (e) {
      data = { _raw: text };
    }
  }

  if (!res.ok) {
    const message = (data && (data.error || data.message)) || data?._raw || `HTTP ${res.status}`;
    const err: any = new Error(message);
    err.status = res.status;
    err.response = data;
    throw err;
  }

  return data as T;
}

// Auth
export const auth = {
  login: (email: string, password: string) =>
    request<{ user: User; token: string }>('/auth/login', {
      method: 'POST',
      body: JSON.stringify({ email, password }),
    }),

  signup: (name: string, email: string, password: string) =>
    request<{ user: User; token: string }>('/auth/signup', {
      method: 'POST',
      body: JSON.stringify({ name, email, password }),
    }),

  me: (token: string) =>
    request<User>('/auth/me', {}, token),

  // ── Google OAuth (server-side polling flow) ──────────────────────────────
  // The app opens `googleMobileUrl(session)` in a browser; the backend runs the
  // whole OAuth handshake with its OWN credentials (GOOGLE_CLIENT_ID/SECRET from
  // its .env), stores the resulting JWT keyed by `session`, then the app polls
  // `googlePoll(session)` to retrieve it. No Google client config lives in the app.
  // `ret=1` tells the backend this build opens the flow with openAuthSessionAsync
  // and can therefore intercept the deep link home, so its callback page should
  // redirect instead of asking the user to close the tab. Older builds omit it
  // and keep the old page — don't drop it without checking those are gone.
  googleMobileUrl: (session: string) =>
    `${BASE_URL}/auth/google/mobile?session=${encodeURIComponent(session)}&ret=1`,

  googlePoll: (session: string) =>
    request<{ ready: boolean; token?: string; error?: string }>(
      `/auth/google/mobile/poll/${encodeURIComponent(session)}`,
      {}
    ),

  // Sign in with Apple (iOS only). The backend verifies Apple's identity token
  // against Apple's public keys and returns our own session token.
  // fullName/email arrive only on the user's FIRST Apple authorization, so
  // they're forwarded here for the server to store then.
  apple: (params: { identityToken: string; fullName?: string | null; email?: string | null }) =>
    request<{ user: User; token: string }>('/auth/apple', {
      method: 'POST',
      body: JSON.stringify(params),
    }),
};

// Users / profile
export const users = {
  me: (token: string) =>
    request<User>('/users/me', {}, token),

  /** Profile picture: a built-in avatar id, a photo (base64 JPEG/PNG), or none. Returns the updated user. */
  setAvatar: (token: string, body: { preset: string } | { photoBase64: string } | { remove: true }) =>
    request<User>('/users/me/avatar', { method: 'PUT', body: JSON.stringify(body) }, token),

  /** Permanently deletes the account and everything in it (server cascades). */
  deleteMe: (token: string) =>
    request<{ ok: true }>('/users/me', { method: 'DELETE' }, token),

  patch: (token: string, data: Partial<{
    name: string;
    age: number | null;
    heightCm: number | null;
    weightKg: number | null;
    goals: string[];
    baselineSelfRating: number | null;
    priorityMode: 'disc' | 'fuel' | 'phys' | null;
    dailyNudgeTime: 'morning' | 'midday' | 'evening' | 'before_bed' | null;
    coachingTone: 'soft' | 'bal' | 'hard' | null;
    notificationsEnabled: boolean | null;
    macroTargets: MacroTargets | null;
  }>) =>
    request<User>('/users/me', { method: 'PATCH', body: JSON.stringify(data) }, token),

  onboarding: (token: string, data: OnboardingPayload) =>
    request<{ user: User; onboardingDone: true }>('/users/onboarding', {
      method: 'POST',
      body: JSON.stringify(data),
    }, token),

  macroTargets: (token: string) =>
    request<MacroTargets>('/users/macro-targets', {}, token),
};

// ── Onboarding (Q&A schema) ──────────────────────────────────────────────────
export type OnboardingQuestion = {
  id: string;
  order: number;
  prompt: string;
  subtitle: string | null;
  type: 'text' | 'compound' | 'multi_select' | 'single_select';
  options: any;            // shape depends on `type` — see server schema
  minSelect: number | null;
  maxSelect: number | null;
  required: boolean;
};

export type OnboardingRecommendation = {
  habits: Array<{
    name: string;
    category: 'build' | 'control';
    reason: string;
    score: number;
    trackCount?: boolean;
    unit?: string;
  }>;
  challenges: Array<{
    id: string;
    title: string;
    durationDays: number;
    theme: string;
    reason: string;
    score: number;
  }>;
};

export const onboarding = {
  questions: (token: string) =>
    request<OnboardingQuestion[]>('/onboarding/questions', {}, token),

  answers: (token: string) =>
    request<Record<string, any>>('/onboarding/answers', {}, token),

  submit: (token: string, answers: Record<string, any>) =>
    request<{ user: User; recommendations: OnboardingRecommendation }>(
      '/onboarding/submit',
      { method: 'POST', body: JSON.stringify({ answers }) },
      token
    ),

  recommendations: (token: string) =>
    request<OnboardingRecommendation>('/onboarding/recommendations', {}, token),
};

// Tasks / Habits
export const tasks = {
  list: (token: string) =>
    request<Task[]>('/tasks', {}, token),

  create: (token: string, data: { name: string; category?: string; days?: number[]; score?: number; tinyVersion?: string; whyStarted?: string; trackCount?: boolean; countUnit?: string | null }) =>
    request<Task>('/tasks', { method: 'POST', body: JSON.stringify(data) }, token),

  update: (token: string, id: string, data: Partial<Task>) =>
    request<Task>('/tasks/' + id, { method: 'PUT', body: JSON.stringify(data) }, token),

  delete: (token: string, id: string) =>
    request<null>('/tasks/' + id, { method: 'DELETE' }, token),
};

// Habit completions & scores
export const habits = {
  score: (token: string, name: string, date: string) =>
    request<HabitScore>(`/habits/${encodeURIComponent(name)}/score?date=${date}`, {}, token),

  dailyScore: (token: string, date: string) =>
    request<{ date: string; score: number }>(`/habits/score/day?date=${date}`, {}, token),

  // `date` (YYYY-MM-DD, the caller's LOCAL day) is sent so the server records the
  // completion on the same calendar day the reads (allStatus / disciplineDay) query
  // by. Without it the server falls back to its own CURRENT_DATE, which drifts from
  // the user's local date across the midnight boundary (e.g. IST is UTC+5:30) and
  // makes a just-completed habit read back as not-done.
  complete: (token: string, name: string, taskId?: string, count?: number | null, failed?: boolean, date?: string) =>
    request<{ ok: boolean; count: number | null }>(`/habits/${encodeURIComponent(name)}/completions`, {
      method: 'POST',
      body: JSON.stringify({ taskId, count, ...(failed ? { failed: true } : {}), ...(date ? { date } : {}) }),
    }, token),

  uncomplete: (token: string, name: string, date?: string) =>
    request<null>(
      `/habits/${encodeURIComponent(name)}/completions${date ? `?date=${date}` : ''}`,
      { method: 'DELETE' },
      token,
    ),

  ranking: (token: string, name: string) =>
    request<{ name: string; normalized: string; ranking: Array<{ userId: string; userName: string; avatar: string | null; streak: number }> }>(
      `/habits/${encodeURIComponent(name)}/ranking`,
      {},
      token
    ),

  shields: (token: string) =>
    request<{ monthKey: string; used: string[]; remaining: number; max: number }>('/habits/shields', {}, token),

  useShield: (token: string, date: string) =>
    request<{ ok: boolean; alreadyUsed?: boolean; remaining: number }>('/habits/shields/use', {
      method: 'POST',
      body: JSON.stringify({ date }),
    }, token),

  badDay: (token: string, date: string) =>
    request<{ ok: boolean }>('/habits/bad-day', {
      method: 'POST',
      body: JSON.stringify({ date }),
    }, token),

  weeklyDebrief: (token: string) =>
    request<{ summary: string; pattern: string; suggestion: string; identity: string }>('/habits/ai/weekly-debrief', { method: 'POST' }, token),

  recoveryNudge: (token: string, data: { habitName: string; streak?: number; tinyVersion?: string; whyStarted?: string }) =>
    request<{ nudge: string; suggestTiny: boolean }>('/habits/ai/recovery-nudge', {
      method: 'POST',
      body: JSON.stringify(data),
    }, token),

  patterns: (token: string) =>
    request<{ patterns: Array<{ insight: string; actionable: string }> }>('/habits/ai/patterns', { method: 'POST' }, token),

  allStatus: (token: string, date: string) =>
    request<Array<{ id: string; normalized_name: string; done: boolean; yFailed: boolean; count: number | null; streak: number }>>(
      `/habits/all/status?date=${date}`, {}, token
    ),

  stats: (token: string, name: string) =>
    request<{
      name: string;
      normalized: string;
      consistency: number;
      currentStreak: number;
      longestStreak: number;
      totalDone: number;
      daysActive: number;
      windowDays: number;
      percentile: number | null;
      totalUsersWithHabit: number;
      doneDates: string[];
    }>(`/habits/${encodeURIComponent(name)}/stats`, {}, token),

  history: (token: string, name: string, from: string, to: string) =>
    request<{ name: string; dates: string[] }>(
      `/habits/history?name=${encodeURIComponent(name)}&from=${from}&to=${to}`,
      {},
      token
    ),

  disciplineDay: (token: string, date: string) =>
    request<{
      date: string;
      buildScore: number;
      controlScore: number;
      overallScore: number;
      buildDone: number;
      buildTotal: number;
      controlDone: number;
      controlTotal: number;
    }>(`/habits/discipline/day?date=${date}`, {}, token),

  disciplineRange: (token: string, from: string, to: string) =>
    request<Array<{
      date: string;
      buildScore: number;
      controlScore: number;
      overallScore: number;
      buildDone: number;
      buildTotal: number;
      controlDone: number;
      controlTotal: number;
    }>>(`/habits/discipline/range?from=${from}&to=${to}`, {}, token),
};

export type BodyPart =
  | 'chest' | 'back' | 'shoulders' | 'legs'
  | 'biceps' | 'triceps' | 'abs' | 'cardio';

export type SetEntry = {
  reps: number;
  weight: number; // kg, 0 = bodyweight
};

export type ExerciseEntry = {
  name: string;
  /** Library id (lib/exercises) when picked from the library; absent for typed-in names. */
  exerciseId?: string;
  sets: SetEntry[];
};

/** Per-exercise history: what you did last time and your heaviest set. */
export type ExerciseStat = {
  key: string;          // exerciseId, or the lower-cased name for typed-in exercises
  name: string;
  lastDate: string;     // YYYY-MM-DD
  lastSets: SetEntry[];
  bestWeight: number;   // kg; 0 = only bodyweight so far
  bestReps: number;     // most reps done at bestWeight
};

export type TrainingType = 'gym' | 'sports' | 'cardio';

export type WorkoutLog = {
  id: string;
  mode: 'simple' | 'detailed';
  category: 'strength' | 'cardio' | 'games' | null;
  rating: number | null;
  activity: string | null;
  durationMins: number | null;
  distanceKm: number | null;
  intensity: number | null;
  notes: string | null;
  exercises: ExerciseEntry[] | null;
  bodyPart: BodyPart | null;
  score: number;
  createdAt: string;
};

// Body parts with icons (used for the chooser grid)
export const BODY_PARTS: { key: BodyPart; label: string; icon: string }[] = [
  { key: 'chest',     label: 'CHEST',     icon: '🫁' },
  { key: 'back',      label: 'BACK',      icon: '🔙' },
  { key: 'shoulders', label: 'SHOULDERS', icon: '💪' },
  { key: 'legs',      label: 'LEGS',      icon: '🦵' },
  { key: 'biceps',    label: 'BICEPS',    icon: '💪' },
  { key: 'triceps',   label: 'TRICEPS',   icon: '🦾' },
  { key: 'abs',       label: 'ABS',       icon: '🟫' },
  { key: 'cardio',    label: 'CARDIO',    icon: '🏃' },
];

// Common sports suggestions
export const SPORTS_SUGGESTIONS = [
  'Basketball', 'Football', 'Soccer', 'Tennis', 'Cricket',
  'Badminton', 'Volleyball', 'Swimming', 'Table Tennis', 'Squash',
];

// Suggested exercises per body part
export const EXERCISE_SUGGESTIONS: Record<BodyPart, string[]> = {
  chest:     ['Bench Press', 'Incline Press', 'Dumbbell Flies', 'Push-ups', 'Cable Crossover', 'Dips'],
  back:      ['Pull-ups', 'Lat Pulldown', 'Barbell Rows', 'Deadlifts', 'T-Bar Rows', 'Face Pulls'],
  shoulders: ['Overhead Press', 'Lateral Raise', 'Front Raise', 'Reverse Flies', 'Shrugs', 'Arnold Press'],
  legs:      ['Squats', 'Lunges', 'Leg Press', 'Romanian Deadlift', 'Leg Curls', 'Calf Raises'],
  biceps:    ['Bicep Curl', 'Hammer Curl', 'Preacher Curl', 'Cable Curl', 'Concentration Curl'],
  triceps:   ['Tricep Pushdown', 'Skull Crushers', 'Overhead Extension', 'Dips', 'Close-Grip Bench'],
  abs:       ['Crunches', 'Plank', 'Leg Raises', 'Russian Twists', 'Cable Crunch', 'Hanging Knee Raise'],
  cardio:    ['Running', 'Cycling', 'Rowing', 'Jump Rope', 'Stair Climber', 'Elliptical'],
};

export type LogResult = {
  logId: string;
  score: number;
  xpEarned: number;
  totalXP: number;
  levelIndex: number;
  levelName: string;
  levelChanged: boolean;
};

// Strength
export const strength = {
  identity: (token: string) =>
    request<StrengthIdentity>('/strength/identity', {}, token),

  log: (token: string, data: {
    mode: 'simple' | 'detailed';
    date: string;
    streak?: number;
    activityKind?: 'running' | 'walking' | 'cycling' | 'other';
    // simple
    rating?: number;
    // detailed
    category?: string;
    activity?: string;
    durationMins?: number;
    intensity?: number;
    distanceKm?: number;
    notes?: string;
    exercises?: ExerciseEntry[];
    bodyPart?: BodyPart;
  }) =>
    request<LogResult>('/strength/log', { method: 'POST', body: JSON.stringify(data) }, token),

  logs: (token: string, date: string) =>
    request<WorkoutLog[]>(`/strength/logs?date=${date}`, {}, token),

  leaderboard: (token: string, date: string) =>
    request<{ date: string; leaderboard: LeaderboardEntry[] }>(`/strength/leaderboard?date=${date}`, {}, token),

  history: (token: string, from: string, to: string) =>
    request<Array<{ date: string; score: number }>>(`/strength/history?from=${from}&to=${to}`, {}, token),

  /** Last sets + best weight per exercise, across all past gym logs. */
  exerciseStats: (token: string) =>
    request<ExerciseStat[]>('/strength/exercise-stats', {}, token),

  /** This week's totals and all-time bests for running, walking and cycling. */
  cardioStats: (token: string, weekStart: string) =>
    request<Record<CardioKind, CardioKindStats>>(`/strength/cardio-stats?weekStart=${weekStart}`, {}, token),
};

export type CardioKind = 'running' | 'walking' | 'cycling';
export type CardioKindStats = {
  week: { km: number; mins: number; count: number };
  bests: { longestKm: number; longestMins: number; fastestPace: number | null }; // pace: s/km
};

// Apple Health / Health Connect sync (see lib/health). The server turns
// imported runs, walks and rides into cardio sessions.
export type HealthWorkoutType = 'running' | 'walking' | 'cycling' | 'hiking' | 'swimming' | 'yoga'
  | 'functionalStrengthTraining' | 'traditionalStrengthTraining' | 'coreTraining' | 'other';
export type HealthWorkoutIn = {
  externalId: string;
  workoutType: HealthWorkoutType;
  startTime: string;
  endTime: string;
  durationSeconds: number;
  distanceMeters?: number;
  calories?: number;
  localDate: string;
};
export const health = {
  syncWorkouts: (token: string, workouts: HealthWorkoutIn[], todayLocal: string) =>
    request<{ ok: boolean; synced: number; logged?: number }>('/health/workouts/sync', {
      method: 'POST', body: JSON.stringify({ workouts, today: todayLocal }),
    }, token),
  syncMetrics: (token: string, metrics: Array<{ date: string; metricType: 'steps' | 'distanceWalkingRunning'; value: number; unit: string }>) =>
    request<{ ok: boolean; synced: number }>('/health/metrics/sync', {
      method: 'POST', body: JSON.stringify({ metrics }),
    }, token),
};

export type FoodLog = {
  id: string;
  mode: 'simple' | 'detailed';
  hadThreeMeals: boolean | null;
  foodQuality: number | null;
  hadJunkFood: boolean | null;
  calories: number | null;
  calorieTarget: number | null;
  protein: number | null;
  proteinTarget: number | null;
  mealsLogged: number | null;
  expectedMeals: number | null;
  junkMeals: number | null;
  notes: string | null;
  score: number;
  createdAt: string;
};

export type FuelLogResult = {
  score: number;
  fuelScore?: number;
  xpEarned?: number;
  levelName?: string;
  levelChanged?: boolean;
};

/** The day's one Fuel score: the better of the quick check-in and logged food. */
export type FuelDayScore = {
  score: number;
  checkinScore: number | null;
  trackedScore: number | null;
  xpEarned: number;
  levelName: string;
  levelChanged: boolean;
};

/** A food you've eaten recently, for one-tap "eat again". */
export type RecentFood = FoodItem & { times: number; usualMeal: MealTime };

export type MealTime = 'morning' | 'brunch' | 'lunch' | 'evening' | 'dinner' | 'snacks';

export type FoodItem = {
  id: string;
  name: string;
  mealTime: MealTime;
  calories: number | null;
  protein: number | null;
  fat: number | null;
  carbs: number | null;
  createdAt: string;
};

// Fuel
export const fuel = {
  identity: (token: string) =>
    request<FuelIdentity>('/fuel/identity', {}, token),

  log: (token: string, data: {
    mode: 'simple' | 'detailed';
    date: string;
    // simple
    hadThreeMeals?: boolean;
    foodQuality?: number;
    hadJunkFood?: boolean;
    // detailed
    calories?: number;
    calorieTarget?: number;
    protein?: number;
    proteinTarget?: number;
    mealsLogged?: number;
    expectedMeals?: number;
    junkMeals?: number;
    notes?: string;
  }) =>
    request<FuelLogResult>('/fuel/log', { method: 'POST', body: JSON.stringify(data) }, token),

  logs: (token: string, date: string) =>
    request<FoodLog[]>(`/fuel/logs?date=${date}`, {}, token),

  history: (token: string, from: string, to: string) =>
    request<Array<{
      date: string;
      foodQuality: number | null;
      hadJunkFood: boolean | null;
      stuckToMeal: boolean | null;
      score: number | null;
    }>>(`/fuel/history?from=${from}&to=${to}`, {}, token),

  items: (token: string, date: string) =>
    request<FoodItem[]>(`/fuel/items?date=${date}`, {}, token),

  addItem: (token: string, data: { date: string; name: string; mealTime: MealTime; calories?: number; protein?: number; fat?: number; carbs?: number }) =>
    request<FoodItem & { day?: FuelDayScore | null }>('/fuel/items', { method: 'POST', body: JSON.stringify(data) }, token),

  deleteItem: (token: string, id: string) =>
    request<{ ok: true; day?: FuelDayScore | null } | null>(`/fuel/items/${id}`, { method: 'DELETE' }, token),

  day: (token: string, date: string) =>
    request<FuelDayScore>(`/fuel/day?date=${date}`, {}, token),

  recent: (token: string) =>
    request<RecentFood[]>('/fuel/items/recent', {}, token),

  /** Log the same food and portion as an earlier entry. */
  eatAgain: (token: string, id: string, data: { date: string; mealTime?: MealTime }) =>
    request<FoodItem & { day?: FuelDayScore | null }>(`/fuel/items/${id}/again`, { method: 'POST', body: JSON.stringify(data) }, token),

  /** Copy one meal (or the whole day when mealTime is left out) to another date. */
  copyItems: (token: string, data: { fromDate: string; toDate: string; mealTime?: MealTime }) =>
    request<{ items: FoodItem[]; day: FuelDayScore | null }>('/fuel/items/copy', { method: 'POST', body: JSON.stringify(data) }, token),

  editItem: (token: string, id: string, data: Partial<{
    name: string; mealTime: MealTime;
    calories: number | null; protein: number | null;
    fat: number | null; carbs: number | null;
  }>) =>
    request<FoodItem>(`/fuel/items/${id}`, { method: 'PUT', body: JSON.stringify(data) }, token),
};

// AI
// Voice input — mirrors server-griittt src/services/voiceParse.ts
export type VoiceLog = {
  taskId: string;
  name: string;
  kind: 'build' | 'control';
  /** done = BUILD completed. resisted / slipped = CONTROL avoided / given in to. */
  outcome: 'done' | 'resisted' | 'slipped';
  count: number | null;
  trackCount: boolean;
  countUnit: string | null;
  quote: string;
  confidence: number;
};

export type VoiceCreate = {
  name: string;
  kind: 'build' | 'control';
  score: number;
  /** 0=Mon … 6=Sun */
  days: number[];
  trackCount: boolean;
  countUnit: string | null;
  targetCount: number | null;
  whyStarted: string | null;
  tinyVersion: string | null;
  matchedPreset: string | null;
  confidence: number;
};

export type VoiceResult = { logs: VoiceLog[]; creates: VoiceCreate[]; unparsed: string[] };

// Voice check-in — mirrors server-griittt src/services/voiceAgent.ts
export type VoiceChatMsg = { role: 'assistant' | 'user'; text: string };
/** Food heard in a voice check-in — mirrors VoiceFood in server voiceAgent.ts. Estimates, not measurements. */
export type VoiceFood = {
  name: string; portion: string; mealTime: MealTime | null;
  calories: number | null; protein: number | null; carbs: number | null; fat: number | null;
};
/** A workout heard in a voice check-in — mirrors VoiceWorkout in server voiceAgent.ts. */
export type VoiceWorkout = {
  category: 'strength' | 'cardio' | 'games';
  activity: string;
  activityKind: 'running' | 'walking' | 'cycling' | 'other' | null;
  bodyPart: BodyPart | null;
  durationMins: number | null;
  distanceKm: number | null;
  effort: 'easy' | 'good' | 'hard' | 'max' | null;
  exercises: { name: string; sets: { reps: number; weight: number | null }[] }[];
};

export type VoiceTurnResult = VoiceResult & {
  /** Absent from servers that predate food and exercise. */
  foods?: VoiceFood[];
  workouts?: VoiceWorkout[];
  /** What to say out loud next. */
  say: string;
  /** Conversation over → show the review screen. */
  done: boolean;
  /** Task ids this turn covered (logged, or answered-but-unloggable). Send back as collected.taskIds. */
  covered: string[];
  /** Natural-voice audio for `say`, when requested and available. Path under API_BASE. */
  audioUrl?: string;
  /** Natural-voice audio for `say` as a base64 MP3 (audio: 'inline'). */
  audio?: string;
  /**
   * audio: 'segments' — `say` as ordered pieces (the reaction, then the next line),
   * each a clip path under API_BASE. Play in order; the reaction's audio is already
   * generating before this response arrives.
   */
  audioSegments?: Array<{ text: string; url: string }>;
};

export const ai = {
  foodCoach: (token: string, data: { dailyLogs: Array<{ date: string; calories: number; protein: number; carbs: number; fats: number }>; calorieGoal: number; proteinGoal: number }) =>
    request<{ tips: string[] }>('/ai/food-coach', { method: 'POST', body: JSON.stringify(data) }, token),

  workout: (token: string, data: { levelName: string; levelIndex: number; totalXP: number; workoutDaysPerWeek: number; recentSessions: Array<{ date: string; completedWeight: number; totalWeight: number; effort: number }> }) =>
    request<{ plan: Array<{ day: string; focus: string; exercises: string[] }> }>('/ai/workout', { method: 'POST', body: JSON.stringify(data) }, token),

  /** Parse a spoken transcript. Writes nothing — see components/voice/Review.tsx for the confirm step. */
  voice: (token: string, transcript: string, date: string) =>
    request<VoiceResult>('/ai/voice', { method: 'POST', body: JSON.stringify({ transcript, date }) }, token),

  /**
   * One turn of the spoken check-in. Stateless server-side: send the whole
   * conversation each time. Empty `messages` returns the opening line (no model
   * call). Writes nothing — see components/voice/Review.tsx for the confirm step.
   */
  voiceTurn: (token: string, data: {
    date: string;
    messages: VoiceChatMsg[];
    collected: { taskIds: string[]; createNames: string[]; pending: number; foods?: number; workouts?: number };
    /** What this build can save from the review screen; the coach only asks about what's listed. */
    supports?: Array<'food_exercise'>;
    /** 'segments' → audioSegments, 'stream' → audioUrl, 'inline' → audio. Omit for the device voice only. */
    audio?: 'segments' | 'stream' | 'inline';
  }) =>
    request<VoiceTurnResult>('/ai/voice/turn', { method: 'POST', body: JSON.stringify(data) }, token),

  snapTrack: (token: string, imageBase64: string) =>
    request<{ name: string; calories: number; protein: number; carbs: number; fats: number; servingNote: string }>(
      '/ai/snap-track',
      { method: 'POST', body: JSON.stringify({ imageBase64 }) },
      token
    ),
};

// Challenges
export type ChallengeTheme = 'physical' | 'health' | 'career' | 'lifestyle';

export type Challenge = {
  id: string;
  title: string;
  description: string;
  domain: string;
  theme: ChallengeTheme;
  habitCategory: 'build' | 'control';
  benefits: string[];
  instructions: string | null;
  durationDays: number;
  isPreset: boolean;
  joined: boolean;
  /** `failed` means the miss allowance ran out — distinct from `abandoned`,
   *  which is the user walking away on purpose. */
  status: 'active' | 'completed' | 'abandoned' | 'failed' | null;
  startedAt: string | null;
  targetDate: string | null;
  /** Days actually verified, NOT days elapsed since joining. */
  daysDone: number;
  completedAt: string | null;
  participantCount: number;

  /** How a day is proven: a habit tick, a logged workout, or a food log. */
  verifySource: 'habit' | 'workout' | 'fuel';
  verifyMinMinutes: number | null;
  daysElapsed: number;
  daysMissed: number;
  /** Misses tolerated before the run fails, including repairs bought. */
  missAllowance: number;
  repairsUsed: number;
  repairsLeft: number;
  /** Yesterday was missed but the run is still alive — the moment to intervene. */
  atRisk: boolean;
};

export type DurationStats = {
  challengeId: string;
  durationDays: number;
  total: number;
  completed: number;
  active: number;
  abandoned: number;
  histogram: Array<{ range: [number, number]; label: string; users: number }>;
};

export const challenges = {
  list: (token: string, domain?: string) =>
    request<Challenge[]>(
      `/challenges${domain ? `?domain=${domain}` : ''}`,
      {},
      token
    ),

  create: (token: string, data: {
    title: string; description?: string; domain: string; durationDays: number;
    theme?: ChallengeTheme; benefits?: string[]; instructions?: string;
    habitCategory?: 'build' | 'control';
  }) =>
    request<Challenge>('/challenges', {
      method: 'POST',
      body: JSON.stringify(data),
    }, token),

  join: (token: string, id: string) =>
    request<{ ok: boolean; startedAt: string; targetDate: string }>(
      `/challenges/${id}/join`,
      { method: 'POST' },
      token
    ),

  abandon: (token: string, id: string) =>
    request<null>(`/challenges/${id}/join`, { method: 'DELETE' }, token),

  /** Buy back one missed day, reviving a failed run. Capped server-side. */
  repair: (token: string, id: string) =>
    request<{ ok: boolean; repairsUsed: number; repairsLeft: number }>(
      `/challenges/${id}/repair`, { method: 'POST' }, token
    ),

  durationStats: (token: string, id: string) =>
    request<DurationStats>(`/challenges/${id}/duration-stats`, {}, token),

  percentile: (token: string, id: string) =>
    request<{ challengeId: string; pace: number; percentile: number | null; totalOthers: number }>(
      `/challenges/${id}/percentile`, {}, token
    ),
};

export const mirror = {
  // `preview` (forming|teaser|full) is a dev override for building all states.
  get: (token: string, preview?: 'forming' | 'teaser' | 'full') => {
    const qs = `?today=${today()}${preview ? `&preview=${preview}` : ''}`;
    return request<MirrorPayload>(`/mirror${qs}`, {}, token);
  },
  // DEV UNLOCK STUB — flips premium so the paywall can be demoed. Real billing later.
  setPremium: (token: string, premium = true) =>
    request<{ isPremium: boolean }>('/mirror/premium', { method: 'POST', body: JSON.stringify({ premium }) }, token),
};

/** Format a Date as YYYY-MM-DD in the device's LOCAL timezone.
 *  Using toISOString() here would format in UTC, which shifts the calendar day
 *  for anyone behind/ahead of UTC (e.g. evening in the Americas reads as
 *  "tomorrow"), causing the wrong day to highlight and logs to land on the
 *  wrong date. */
export function toDateStr(d: Date): string {
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

/** Local-timezone "today" as YYYY-MM-DD. */
export function today(): string {
  return toDateStr(new Date());
}

/** Shift a YYYY-MM-DD date string by `days` (local calendar days). */
export function shiftDate(base: string, days: number): string {
  const d = new Date(base + 'T00:00:00'); // parse as local midnight
  d.setDate(d.getDate() + days);
  return toDateStr(d);
}

// ── Plans: advice turned into a routine (spec: docs/plans-spec.md) ───────────

export type PlanFamily = 'hair' | 'skin' | 'weight' | 'sleep' | 'gut' | 'focus' | 'other';
export type PlanQuestion = { id: string; text: string; options: string[] };
export type PlanIntake = {
  family: PlanFamily;
  title: string;
  /** 'crisis' → show `reply` and stop; 'see_doctor' → show `reply`, may continue. */
  concern: 'none' | 'see_doctor' | 'crisis';
  questions: PlanQuestion[];
  reply?: string;
};
export type PlanActionKind = 'daily' | 'weekly' | 'avoid' | 'once';
export type PlanDraftAction = {
  level: number;
  kind: PlanActionKind;
  name: string;
  whenText: string | null;
  why: string;
  tiny: string | null;
  /** Weekly only: 0 = Monday … 6 = Sunday. */
  days: number[] | null;
};
export type PlanSignal = { label: string; unit: string; direction: 'down' | 'up'; howTo: string };
export type PlanDraft = {
  title: string;
  durationDays: 30 | 60 | 90;
  goalFamily: PlanFamily;
  causes: { label: string; why: string }[];
  actions: PlanDraftAction[];
  timeline: { fromWeek: number; toWeek: number; text: string }[];
  redFlags: string[];
  signal: PlanSignal | null;
  /** Items from the user's pasted advice that were left out, and why. */
  dropped: { item: string; reason: string }[];
};
export type Adherence = { due: number; followed: number; rate: number | null };
export type PlanSummary = {
  id: string;
  title: string;
  goal_family: PlanFamily;
  status: 'active' | 'paused' | 'completed' | 'ended';
  day: number;
  duration_days: number;
  level: number;
  finished: boolean;
  adherence: { last7: Adherence; all: Adherence };
  nextCheckpoint: { day: number; due_on: string; done_at: string | null } | null;
};
export type PlanCreateInput = {
  title: string;
  goalText: string;
  source: 'goal' | 'pasted' | 'coach';
  sourceText?: string | null;
  goalFamily: PlanFamily;
  intake: Record<string, string>;
  causes: PlanDraft['causes'];
  timeline: PlanDraft['timeline'];
  redFlags: string[];
  signal: PlanSignal | null;
  durationDays: 30 | 60 | 90;
  actions: PlanDraftAction[];
  replaceExisting?: boolean;
};

export const plans = {
  intake: (token: string, goalText: string, sourceText?: string | null) =>
    request<PlanIntake>('/plans/intake', { method: 'POST', body: JSON.stringify({ goalText, sourceText }) }, token),
  draft: (token: string, body: { goalText: string; sourceText?: string | null; family: PlanFamily; intake: Record<string, string> }) =>
    request<PlanDraft>('/plans/draft', { method: 'POST', body: JSON.stringify(body) }, token),
  /** 409 with `openPlanId` when another plan is running and replaceExisting isn't set. */
  create: (token: string, body: PlanCreateInput) =>
    request<PlanSummary & Record<string, any>>('/plans', { method: 'POST', body: JSON.stringify({ ...body, today: today() }) }, token),
  list: (token: string) => request<PlanSummary[]>(`/plans?today=${today()}`, {}, token),
  get: (token: string, id: string) => request<PlanDetail>(`/plans/${id}?today=${today()}`, {}, token),
  setStatus: (token: string, id: string, status: 'active' | 'paused' | 'ended') =>
    request<PlanDetail>(`/plans/${id}`, { method: 'PATCH', body: JSON.stringify({ status, today: today() }) }, token),
  editAction: (token: string, id: string, action: { id: string; name?: string; whenText?: string | null; why?: string; tiny?: string | null; days?: number[] }) =>
    request<PlanDetail>(`/plans/${id}`, { method: 'PATCH', body: JSON.stringify({ actions: [action], today: today() }) }, token),
  /** 409 when the level is full (`full: 'now' | 'later'`). */
  addAction: (token: string, id: string, action: { kind: PlanActionKind; name: string; whenText?: string | null; why?: string | null; tiny?: string | null; days?: number[] | null; when: 'now' | 'later' }) =>
    request<PlanDetail>(`/plans/${id}/actions`, { method: 'POST', body: JSON.stringify({ ...action, today: today() }) }, token),
  removeAction: (token: string, id: string, actionId: string) =>
    request<PlanDetail>(`/plans/${id}/actions/${actionId}?today=${today()}`, { method: 'DELETE' }, token),
  stepDone: (token: string, id: string, actionId: string, done: boolean) =>
    request<PlanDetail>(`/plans/${id}/actions/${actionId}/done`, { method: 'POST', body: JSON.stringify({ done, today: today() }) }, token),
  /** Suggestions from pasted advice for a running plan. Nothing is saved yet. */
  importAdvice: (token: string, id: string, sourceText: string) =>
    request<{ suggestions: (PlanDraftAction & { duplicateOf: string | null })[]; dropped: { item: string; reason: string }[] }>(
      `/plans/${id}/import`, { method: 'POST', body: JSON.stringify({ sourceText }) }, token),
  applyImport: (token: string, id: string, actions: (Omit<PlanDraftAction, 'level'> & { when: 'now' | 'later' })[]) =>
    request<{ plan: PlanDetail; placed: { name: string; level: number; now: boolean }[]; skipped: string[] }>(
      `/plans/${id}/import/apply`, { method: 'POST', body: JSON.stringify({ actions, today: today() }) }, token),
  levelUp: (token: string, id: string) =>
    request<PlanDetail>(`/plans/${id}/level-up`, { method: 'POST', body: JSON.stringify({ today: today() }) }, token),
  finish: (token: string, id: string, keepActionIds: string[]) =>
    request<PlanDetail>(`/plans/${id}/finish`, { method: 'POST', body: JSON.stringify({ keepActionIds, today: today() }) }, token),
};

export type PlanActionRow = {
  id: string;
  level: number;
  position: number;
  kind: PlanActionKind;
  name: string;
  when_text: string | null;
  why: string;
  tiny: string | null;
  days: number[] | null;
  task_id: string | null;
  unlocked_on: string | null;
  done_at: string | null;
  locked: boolean;
  dueToday: boolean;
  doneToday: boolean;
  slippedToday: boolean;
};
export type PlanLevelUp =
  | { eligible: true; nextLevel: number }
  | { eligible: false; reason: 'max_level' | 'too_soon' | 'low_adherence' | 'no_actions' | 'not_active'; daysLeft?: number; rate?: number | null };
export type PlanDetail = PlanSummary & {
  goal_text: string;
  causes: { label: string; why: string }[];
  timeline: { fromWeek: number; toWeek: number; text: string }[];
  red_flags: string[];
  signal: PlanSignal | null;
  started_on: string;
  actions: PlanActionRow[];
  checkpoints: { day: number; due_on: string; done_at: string | null; signal_value: number | null; adherence: number | null; decision: string | null }[];
  series: { date: string; rate: number | null }[];
  levelUp: PlanLevelUp;
};

// ── Coach chat ────────────────────────────────────────────────────────────────

export type CoachMessage = {
  id: string;
  role: 'user' | 'coach';
  text: string;
  /** Button under a coach reply: start a plan from it, or add it to the running plan. */
  offer: 'make_plan' | 'add_to_plan' | null;
  plan_goal: string | null;
  flagged: string | null;
  created_at: string;
};

export type CoachThread = { id: string; title: string; updated_at: string; preview: string | null };

export const coach = {
  threads: (token: string) =>
    request<{ threads: CoachThread[]; remaining: number }>('/coach/threads', {}, token),
  messages: (token: string, threadId: string) =>
    request<{ thread: { id: string; title: string }; messages: CoachMessage[]; remaining: number }>(`/coach/threads/${threadId}/messages`, {}, token),
  /** No threadId starts a new chat. 429 with `cap: true` once today's messages are used. */
  send: (token: string, text: string, threadId: string | null) =>
    request<{ thread: { id: string; title: string }; messages: CoachMessage[]; remaining: number }>(
      '/coach/messages', { method: 'POST', body: JSON.stringify({ text, threadId, today: today() }) }, token),
  rename: (token: string, threadId: string, title: string) =>
    request<CoachThread>(`/coach/threads/${threadId}`, { method: 'PATCH', body: JSON.stringify({ title }) }, token),
  remove: (token: string, threadId: string) => request<null>(`/coach/threads/${threadId}`, { method: 'DELETE' }, token),
};

// ── Challenge invites & buddies ───────────────────────────────────────────────

export type InvitePreview = {
  code: string;
  inviter: string;
  challenge: { id: string; title: string; durationDays: number; domain: string; benefits: string[]; color: string };
};
export type Buddy = { id: string; name: string; status: string; daysDone: number; durationDays: number; canNudge: boolean };
export type BuddyNews = { id: string; kind: 'nudge' | 'joined' | 'completed'; createdAt: string; challengeId: string; challengeTitle: string; from: string };

export const invites = {
  create: (token: string, challengeId: string) =>
    request<{ code: string; url: string; playUrl: string }>(`/challenges/${challengeId}/invite`, { method: 'POST' }, token),
  preview: (code: string) => request<InvitePreview>(`/invites/${encodeURIComponent(code)}`),
  /** 409 with `own: true` for your own invite. */
  accept: (token: string, code: string) =>
    request<{ challengeId: string; joined: boolean; alreadyBuddies: boolean }>(`/invites/${encodeURIComponent(code)}/accept`, { method: 'POST' }, token),
  buddies: (token: string, challengeId: string) => request<Buddy[]>(`/challenges/${challengeId}/buddies`, {}, token),
  /** 429 when already nudged today. */
  nudge: (token: string, challengeId: string, buddyId: string) =>
    request<{ ok: boolean }>(`/challenges/${challengeId}/buddies/${buddyId}/nudge`, { method: 'POST' }, token),
  news: (token: string) => request<BuddyNews[]>('/nudges', {}, token),
  seen: (token: string, ids: string[]) => request<null>('/nudges/seen', { method: 'POST', body: JSON.stringify({ ids }) }, token),
};

// ── Fit plan (server src/fitplan) ───────────────────────────────────────────

export type FitGoal = 'lose' | 'muscle' | 'both' | 'fit';
export type FitJoint = 'knees' | 'back' | 'shoulders';
export type FitProfile = {
  goal: FitGoal;
  sex: 'male' | 'female' | 'unsaid';
  age: number;
  heightCm: number;
  weightKg: number;
  targetKg: number | null;
  activity: 'desk' | 'feet' | 'physical';
  injuries: FitJoint[];
  experience: 'never' | 'past' | 'regular';
  place: 'gym' | 'home' | 'home_db';
  /** 0 = Monday … 6 = Sunday. */
  days: number[];
  minutes: 20 | 30 | 45 | 60;
  time: 'morning' | 'evening';
  diet: 'veg' | 'egg' | 'nonveg' | 'vegan';
  blocker: 'time' | 'motivation' | 'know_how' | 'cravings';
};
export type FitMove = {
  id: string; name: string; sets: number;
  reps: string | null; seconds: number | null; restSec: number; tip: string;
};
export type FitWorkout = { key: string; title: string; focus: string; minutes: number; warmup: FitMove; moves: FitMove[] };
export type FitPlanData = {
  version: 1;
  calories: number; protein: number; fat: number; carbs: number;
  maintenance: number; calorieNote: string;
  weeks: number; goalWeeks: number; kgPerWeek: number | null; milestone: string;
  /** Monday … Sunday: a workout key or 'rest'. */
  week: string[];
  workouts: FitWorkout[];
  restDay: { steps: number; stretchMin: number };
  proteinFoods: string[];
  why: string[];
  support: string;
};
export type FitPlanState = {
  profile: FitProfile;
  plan: FitPlanData;
  startDate: string;
  done: { date: string; key: string }[];
};

export const fitplan = {
  get: (token: string) => request<FitPlanState | null>('/fitplan', {}, token),
  preview: (token: string, profile: FitProfile) =>
    request<{ plan: FitPlanData }>('/fitplan/preview', { method: 'POST', body: JSON.stringify(profile) }, token),
  save: (token: string, profile: FitProfile) =>
    request<FitPlanState>('/fitplan', { method: 'PUT', body: JSON.stringify({ profile, startDate: today() }) }, token),
  complete: (token: string, key: string) =>
    request<FitPlanState>('/fitplan/sessions', { method: 'POST', body: JSON.stringify({ date: today(), key }) }, token),
  stop: (token: string) => request<{ ok: true }>('/fitplan', { method: 'DELETE' }, token),
};
