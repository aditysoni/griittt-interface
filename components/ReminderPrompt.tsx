import React, { useEffect, useState } from 'react';
import { StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { NotificationPreview } from './reminders/NotificationPreview';
import { lineFor, type Tone } from '../lib/reminderCopy';
import type { AppTheme } from './ThemeContext';
import { useAuth } from '../lib/auth';
import { askPermission, NudgeSlot, openSystemSettings, permissionState, PermissionState, SLOT_TIME } from '../lib/reminders';
import { slotLabel } from '../lib/useReminders';

const DISMISSED_KEY = 'grittt:reminderPromptDismissedAt';
/** "Not now" quiets the card for a week, not forever — reminders matter too much. */
const SNOOZE_MS = 7 * 24 * 60 * 60 * 1000;

/**
 * Home-screen card asking to turn reminders on. For people who onboarded before
 * reminders existed (they were never asked), or who said no. Explains what
 * they'll get before the system prompt appears, which is when people say yes.
 */
export function ReminderPrompt({ theme, onEnabled }: { theme: AppTheme; onEnabled: () => void }) {
  const { user } = useAuth();
  const [perm, setPerm] = useState<PermissionState | null>(null);
  const [hidden, setHidden] = useState(true);

  useEffect(() => {
    let alive = true;
    (async () => {
      const p = await permissionState();
      let snoozed = false;
      try {
        const at = Number(await AsyncStorage.getItem(DISMISSED_KEY));
        snoozed = !!at && Date.now() - at < SNOOZE_MS;
      } catch {}
      if (!alive) return;
      setPerm(p);
      setHidden(snoozed || p === 'granted' || p === 'unavailable');
    })();
    return () => { alive = false; };
  }, []);

  if (hidden || !perm || user?.notificationsEnabled === false) return null;

  const blocked = perm === 'denied';
  const slot = (user?.dailyNudgeTime as NudgeSlot | null) ?? 'evening';
  const time = slotLabel(slot);
  // The real wording of tonight's nudge, shown sliding in on a lock screen.
  const at = new Date(); at.setHours(SLOT_TIME[slot].h, SLOT_TIME[slot].m, 0, 0);
  const preview = lineFor(0, at, (user?.coachingTone as Tone | null) ?? 'bal', (user?.name ?? '').trim().split(/\s+/)[0] ?? '');

  async function turnOn() {
    if (blocked) { openSystemSettings(); return; }
    const ok = await askPermission();
    if (ok) { setHidden(true); onEnabled(); }
    else setPerm(await permissionState());
  }

  function notNow() {
    setHidden(true);
    AsyncStorage.setItem(DISMISSED_KEY, String(Date.now())).catch(() => {});
  }

  return (
    <View style={[st.card, { backgroundColor: theme.card, borderColor: theme.border }]}>
      {!blocked && <NotificationPreview title={preview.title} body={preview.body} clock={time.replace(/\s?[AP]M$/i, '')} height={140} />}
      <View style={st.body}>
        <Text style={[st.title, { color: theme.text }]}>
          {blocked ? 'Reminders are blocked' : 'Never miss a day'}
        </Text>
        <Text style={[st.text, { color: theme.textSecondary }]}>
          {blocked
            ? 'Notifications are off for Grittt in your phone settings. Turn them on to get your daily nudge.'
            : `One nudge at ${time}, skipped on days you've already logged, and a heads-up before a streak breaks. Want a set time for one habit? Long-press it.`}
        </Text>
        <View style={st.row}>
          <TouchableOpacity onPress={turnOn} style={[st.cta, { backgroundColor: theme.inverse }]} activeOpacity={0.85}>
            <Text style={[st.ctaText, { color: theme.inverseText }]}>{blocked ? 'OPEN SETTINGS' : 'TURN ON'}</Text>
          </TouchableOpacity>
          <TouchableOpacity onPress={notNow} hitSlop={10}>
            <Text style={[st.later, { color: theme.textTertiary }]}>Not now</Text>
          </TouchableOpacity>
        </View>
      </View>
    </View>
  );
}

const st = StyleSheet.create({
  card: { gap: 14, borderWidth: 1, borderRadius: 18, padding: 14, marginHorizontal: 16, marginBottom: 14 },
  body: { gap: 6 },
  title: { fontFamily: 'Inter_900Black', fontSize: 15 },
  text: { fontFamily: 'Inter_500Medium', fontSize: 13, lineHeight: 19 },
  row: { flexDirection: 'row', alignItems: 'center', gap: 16, marginTop: 6 },
  cta: { paddingHorizontal: 16, paddingVertical: 10, borderRadius: 10 },
  ctaText: { fontFamily: 'Inter_900Black', fontSize: 11, letterSpacing: 2 },
  later: { fontFamily: 'Inter_600SemiBold', fontSize: 13 },
});
