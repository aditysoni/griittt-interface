import { Linking, Platform } from 'react-native';
import { requireOptionalNativeModule } from 'expo-modules-core';
import { lineFor, SCHEDULE_DAYS, streakLine, Tone } from './reminderCopy';
import { track } from './analytics';
import { habitReminderLine, type ClockTime } from './habitReminders';
import { avatarImage, streakImage } from './notifImages';

/**
 * Daily reminders, scheduled on the phone.
 *
 * Nothing here talks to the server: the app knows the user's chosen time, tone
 * and whether today is logged, so it schedules one-off reminders for the days
 * ahead and replaces the whole set every time something changes (app opened,
 * a habit logged, settings saved). That gives three properties for free:
 *   - logging today removes today's reminder;
 *   - reminders for later days only fire if the app stayed closed, so their
 *     wording can honestly say "missed you";
 *   - they back off (days 2, 3, 5, 7, 10) instead of nagging forever.
 */

export type NudgeSlot = 'morning' | 'midday' | 'evening' | 'before_bed';

/** Inside the ranges onboarding shows ("6–10 am", "11 am–2 pm", "5–8 pm", "9–11 pm"). */
export const SLOT_TIME: Record<NudgeSlot, { h: number; m: number }> = {
  morning:    { h: 8,  m: 0 },
  midday:     { h: 12, m: 30 },
  evening:    { h: 19, m: 0 },
  before_bed: { h: 21, m: 30 },
};
const STREAK_ALERT = { h: 21, m: 0 };

// Android fixes a channel's sound and importance the first time it is created and
// ignores later changes, so a change to either needs a new id. v2 was silent (see
// the note on `sound` below); v3 is the first that rings.
const CHANNEL_DAILY = 'daily-reminder-v3';
const CHANNEL_STREAK = 'streak-alerts-v3';
const OLD_CHANNELS = ['daily-reminder', 'streak-alerts', 'daily-reminder-v2', 'streak-alerts-v2'];
const CHANNEL_HABIT = 'habit-reminders-v1';
/** Notifications with a "Mark done" button. */
const CATEGORY_HABIT = 'grittt-habit';
/** Days ahead each habit reminder is scheduled; reopening the app tops it up. */
const HABIT_DAYS_AHEAD = 3;
/** iOS keeps at most 64 pending; leave room for the daily set. */
const MAX_HABIT_NOTIFS = 52;

// expo-notifications throws at import on builds made before it was added, so it
// is loaded only once its native side is known to be there. On such builds every
// function here quietly does nothing.
type NotificationsModule = typeof import('expo-notifications');
let cached: NotificationsModule | null | undefined;
function N(): NotificationsModule | null {
  if (cached !== undefined) return cached;
  try {
    cached = requireOptionalNativeModule('ExpoNotificationScheduler') ? require('expo-notifications') : null;
  } catch {
    cached = null;
  }
  return cached ?? null;
}

let configured = false;
/** Channels + foreground behaviour. Safe to call repeatedly. */
async function configure(n: NotificationsModule) {
  if (configured) return;
  configured = true;
  // A reminder to open the app is pointless while it's open — except the
  // development test reminder, which has to be visible to be tested.
  n.setNotificationHandler({
    handleNotification: async notif => {
      const test = !!notif.request.content.data?.test;
      return { shouldShowBanner: test, shouldShowList: test, shouldPlaySound: test, shouldSetBadge: false };
    },
  });
  // "Mark done" opens the app and ticks the habit (see onReminderTap).
  await n.setNotificationCategoryAsync(CATEGORY_HABIT, [
    { identifier: 'done', buttonTitle: 'Mark done ✓', options: { opensAppToForeground: true } },
  ]).catch(() => {});
  if (Platform.OS === 'android') {
    // Two channels so people can mute one kind in system settings and keep the other.
    // HIGH = sound + a heads-up banner. At DEFAULT, several Android skins (MIUI,
    // ColorOS, Funtouch) deliver silently, and a reminder nobody notices is useless.
    // It's still one a day, and people can lower it in system settings.
    // No `sound` key on purpose: leaving it out gives the phone's default
    // notification tone. Any string is looked up as a bundled sound FILE, and a
    // missing file means silence — `sound: 'default'` made v2 vibrate-only.
    const common = {
      importance: n.AndroidImportance.HIGH,
      vibrationPattern: [0, 220, 120, 220],
      lightColor: '#C6F432',
      lockscreenVisibility: n.AndroidNotificationVisibility.PUBLIC,
    };
    await n.setNotificationChannelAsync(CHANNEL_DAILY, {
      ...common,
      name: 'Daily reminder',
      description: 'One nudge a day at the time you chose, skipped once you have logged.',
    });
    await n.setNotificationChannelAsync(CHANNEL_STREAK, {
      ...common,
      name: 'Streak alerts',
      description: 'An evening heads-up when a streak would break at midnight.',
    });
    await n.setNotificationChannelAsync(CHANNEL_HABIT, {
      ...common,
      name: 'Habit reminders',
      description: 'The times you set on individual habits, skipped once that habit is done.',
    });
    // Drop the first-version channels so settings don't list them twice.
    for (const id of OLD_CHANNELS) await n.deleteNotificationChannelAsync(id).catch(() => {});
  }
}

export type PermissionState = 'granted' | 'denied' | 'undetermined' | 'unavailable';

export async function permissionState(): Promise<PermissionState> {
  const n = N();
  if (!n) return 'unavailable';
  try {
    const p = await n.getPermissionsAsync();
    if (p.granted) return 'granted';
    return p.canAskAgain ? 'undetermined' : 'denied';
  } catch {
    return 'unavailable';
  }
}

/** Shows the system prompt if it still can. Resolves true when reminders can be shown. */
export async function askPermission(): Promise<boolean> {
  const n = N();
  if (!n) return false;
  try {
    await configure(n); // Android 13 needs a channel to exist before it will prompt
    const p = await n.requestPermissionsAsync();
    track('reminders_permission', { granted: p.granted });
    return p.granted;
  } catch {
    return false;
  }
}

/** After a permanent "Don't allow", only the system settings page can turn them back on. */
export function openSystemSettings() {
  Linking.openSettings().catch(() => {});
}

export async function cancelAll() {
  const n = N();
  if (!n) return;
  try { await n.cancelAllScheduledNotificationsAsync(); } catch {}
}

export type ReminderState = {
  enabled: boolean;
  slot: NudgeSlot | null;
  tone: Tone | null;
  name: string | null;
  /** users.avatar_url: a built-in character is shown on daily nudges. */
  avatar: string | null;
  /** Any habit logged today (done, or a control habit marked either way). */
  loggedToday: boolean;
  /** The build habit with the longest streak that is still open today, if any. */
  atRisk: { id: string; habit: string; streak: number } | null;
  /** Habits with their own reminder time. */
  habitReminders: {
    id: string; name: string; time: ClockTime;
    /** 0 = Monday … 6 = Sunday; empty or null = every day. */
    days: number[] | null;
    doneToday: boolean; streak: number;
    /** Build habits without a count can be ticked from the notification. */
    canMarkDone: boolean;
  }[];
};

const at = (base: Date, dayAhead: number, t: { h: number; m: number }) => {
  const d = new Date(base);
  d.setDate(d.getDate() + dayAhead);
  d.setHours(t.h, t.m, 0, 0);
  return d;
};

/** Replace every scheduled reminder with the right set for this state. */
export async function syncReminders(s: ReminderState) {
  const n = N();
  if (!n) return;
  try {
    // Replace our scheduled set, but leave a pending test reminder to fire.
    for (const r of await n.getAllScheduledNotificationsAsync()) {
      if (!r.identifier.startsWith('grittt-test-')) await n.cancelScheduledNotificationAsync(r.identifier);
    }
    if (!s.enabled) return;
    if (!(await n.getPermissionsAsync()).granted) return;
    await configure(n);

    const now = new Date();
    const tone: Tone = s.tone ?? 'bal';
    const first = (s.name ?? '').trim().split(/\s+/)[0] ?? '';
    const slot = SLOT_TIME[s.slot ?? 'evening'];
    // A streak worth protecting turns tonight's reminder into a streak alert.
    const streakToday = !s.loggedToday && s.atRisk && s.atRisk.streak >= 2 ? s.atRisk : null;
    const [face, flame] = await Promise.all([avatarImage(s.avatar), streakImage()]);

    for (const dayAhead of SCHEDULE_DAYS) {
      const when = at(now, dayAhead, slot);
      if (when <= now) continue;
      if (dayAhead === 0 && s.loggedToday) continue;
      const late = dayAhead === 0 && streakToday && slot.h >= STREAK_ALERT.h;
      const line = late ? streakLine(tone, streakToday!.habit, streakToday!.streak) : lineFor(dayAhead, when, tone, first);
      await n.scheduleNotificationAsync({
        identifier: `grittt-day-${dayAhead}`,
        content: {
          title: line.title, body: line.body, sound: true, image: late ? flame : face,
          data: { url: '/', focus: late ? streakToday!.id : undefined },
        },
        trigger: { type: n.SchedulableTriggerInputTypes.DATE, date: when, channelId: late ? CHANNEL_STREAK : CHANNEL_DAILY },
      });
    }

    // Earlier slots get a separate evening alert, and only when a streak is on the line.
    if (streakToday && slot.h < STREAK_ALERT.h) {
      const when = at(now, 0, STREAK_ALERT);
      if (when > now) {
        const line = streakLine(tone, streakToday.habit, streakToday.streak);
        await n.scheduleNotificationAsync({
          identifier: 'grittt-streak',
          content: { title: line.title, body: line.body, sound: true, image: flame, data: { url: '/', focus: streakToday.id } },
          trigger: { type: n.SchedulableTriggerInputTypes.DATE, date: when, channelId: CHANNEL_STREAK },
        });
      }
    }

    // Each habit's own reminder, on the days it's due, from today on.
    const slots: { when: Date; r: ReminderState['habitReminders'][number]; dayAhead: number }[] = [];
    for (const r of s.habitReminders) {
      for (let dayAhead = 0; dayAhead < HABIT_DAYS_AHEAD; dayAhead++) {
        const when = at(now, dayAhead, r.time);
        if (when <= now) continue;
        if (dayAhead === 0 && r.doneToday) continue;
        const weekday = (when.getDay() + 6) % 7;
        if (r.days?.length && !r.days.includes(weekday)) continue;
        slots.push({ when, r, dayAhead });
      }
    }
    slots.sort((a, b) => +a.when - +b.when);
    for (const { when, r, dayAhead } of slots.slice(0, MAX_HABIT_NOTIFS)) {
      const line = habitReminderLine(tone, r.name, dayAhead === 0 ? r.streak : 0);
      await n.scheduleNotificationAsync({
        identifier: `grittt-habit-${r.id}-${dayAhead}`,
        content: {
          title: line.title, body: line.body, sound: true,
          categoryIdentifier: r.canMarkDone ? CATEGORY_HABIT : undefined,
          data: { url: '/', focus: r.id, habitName: r.name },
        },
        trigger: { type: n.SchedulableTriggerInputTypes.DATE, date: when, channelId: CHANNEL_HABIT },
      });
    }
  } catch (err: any) {
    console.warn('reminders: could not schedule', err?.message);
  }
}

/**
 * Calls `onOpen` when the user taps a reminder — including the tap that launched
 * the app from closed. Returns an unsubscribe function.
 */
export type ReminderTap = {
  url: string;
  /** The habit to show (and highlight) when the app opens. */
  focus?: string;
  /** True when they pressed "Mark done" rather than the notification itself. */
  markDone: boolean;
};

export function onReminderTap(onOpen: (tap: ReminderTap) => void): () => void {
  const n = N();
  if (!n) return () => {};
  const handle = (r: { actionIdentifier?: string; notification: { request: { content: { data?: any } } } } | null) => {
    const data = r?.notification.request.content.data;
    if (typeof data?.url !== 'string') return;
    onOpen({ url: data.url, focus: typeof data.focus === 'string' ? data.focus : undefined, markDone: r?.actionIdentifier === 'done' });
  };
  n.getLastNotificationResponseAsync().then(r => { handle(r); n.clearLastNotificationResponseAsync?.().catch(() => {}); }).catch(() => {});
  const sub = n.addNotificationResponseReceivedListener(handle);
  return () => sub.remove();
}

/**
 * Development only: fire a real reminder in a few seconds, through the same
 * channels and wording as the scheduled ones, so the look and the tap-to-open
 * can be checked without waiting for the evening. Resolves false without permission.
 */
export async function sendTestReminder(
  kind: 'daily' | 'streak', tone: Tone | null, name: string | null, avatar: string | null = null,
): Promise<boolean> {
  const n = N();
  if (!n || !(await askPermission())) return false;
  const t: Tone = tone ?? 'bal';
  const first = (name ?? '').trim().split(/\s+/)[0] ?? '';
  const line = kind === 'streak' ? streakLine(t, 'Go to the gym', 12) : lineFor(0, new Date(), t, first);
  const image = kind === 'streak' ? await streakImage() : await avatarImage(avatar);
  await n.scheduleNotificationAsync({
    identifier: `grittt-test-${kind}`,
    content: { title: line.title, body: line.body, sound: true, image, data: { url: '/', test: true } },
    trigger: {
      type: n.SchedulableTriggerInputTypes.TIME_INTERVAL, seconds: 5,
      channelId: kind === 'streak' ? CHANNEL_STREAK : CHANNEL_DAILY,
    },
  });
  return true;
}

/**
 * Development only: what Android actually has stored for this app's channels,
 * plus the permission. Channel settings can differ from what the code asked for
 * (the phone, or the user, can override them), so this is the ground truth.
 */
export async function diagnoseReminders(): Promise<string> {
  const n = N();
  if (!n) return 'Notifications module is not in this build.';
  await configure(n);
  const perm = await n.getPermissionsAsync();
  const channels = Platform.OS === 'android' ? await n.getNotificationChannelsAsync() : [];
  const imp = (i: number | undefined) =>
    ({ 0: 'unspecified', 1: 'none', 2: 'min', 3: 'low', 4: 'default', 5: 'high', 6: 'max' } as Record<number, string>)[i ?? -1] ?? String(i);
  const lines = channels.map(c =>
    `• ${c.id}\n   importance: ${imp(c.importance as any)}, sound: ${c.sound ?? 'NONE'}, vibrate: ${c.enableVibrate ? 'yes' : 'no'}, bypass DND: ${c.bypassDnd ? 'yes' : 'no'}`);
  const scheduled = await n.getAllScheduledNotificationsAsync();
  return [
    `Permission: ${perm.granted ? 'granted' : perm.status}`,
    `Android SDK: ${Platform.Version}`,
    `Scheduled: ${scheduled.length} (${scheduled.map(r => r.identifier.replace('grittt-', '')).join(', ') || 'none'})`,
    '',
    'Channels:',
    ...(lines.length ? lines : ['(none)']),
  ].join('\n');
}
