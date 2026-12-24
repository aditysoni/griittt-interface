// "Remind me at…" for one habit: pick a time, see the real notification animate
// in, save. Opened from a habit's long-press menu or its bell.

import React, { useEffect, useState } from 'react';
import { Alert, Modal, Platform, ScrollView, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import * as Haptics from 'expo-haptics';
import type { AppTheme } from '../ThemeContext';
import { useAuth } from '../../lib/auth';
import { askPermission, openSystemSettings, permissionState } from '../../lib/reminders';
import { clockLabel, ClockTime, habitReminderLine, setHabitReminder, useHabitReminders } from '../../lib/habitReminders';
import type { Tone } from '../../lib/reminderCopy';
import { track } from '../../lib/analytics';
import { NotificationPreview } from './NotificationPreview';

const QUICK: ClockTime[] = [{ h: 7, m: 0 }, { h: 9, m: 0 }, { h: 12, m: 30 }, { h: 18, m: 0 }, { h: 21, m: 0 }];
const DAY = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];

const same = (a: ClockTime, b: ClockTime) => a.h === b.h && a.m === b.m;
const shift = (t: ClockTime, mins: number): ClockTime => {
  const total = (((t.h * 60 + t.m + mins) % 1440) + 1440) % 1440;
  return { h: Math.floor(total / 60), m: total % 60 };
};

export type ReminderHabit = {
  id: string; name: string; days: number[] | null; streak: number;
  category: string | null; track_count?: boolean;
};

export function HabitReminderSheet({ habit, theme, onClose, onSaved }: {
  habit: ReminderHabit | null; theme: AppTheme; onClose: () => void; onSaved: () => void;
}) {
  const { user } = useAuth();
  const all = useHabitReminders();
  const existing = habit ? all[habit.id] : undefined;
  const [time, setTime] = useState<ClockTime>({ h: 18, m: 0 });

  useEffect(() => { if (habit) setTime(existing ?? { h: 18, m: 0 }); }, [habit?.id]); // eslint-disable-line react-hooks/exhaustive-deps

  if (!habit) return null;
  const tone = (user?.coachingTone as Tone | null) ?? 'bal';
  const line = habitReminderLine(tone, habit.name, habit.streak);
  const canMarkDone = habit.category !== 'control' && !habit.track_count;
  const clock = clockLabel(time).replace(/\s?[AP]M$/i, '');
  const dayText = habit.days?.length && habit.days.length < 7
    ? `On ${[...habit.days].sort().map(d => DAY[d]).join(', ')}, when this habit is due.`
    : 'Every day.';

  function pick(t: ClockTime) {
    setTime(t);
    Haptics.selectionAsync().catch(() => {});
  }

  async function save() {
    let perm = await permissionState();
    if (perm === 'unavailable') {
      Alert.alert('Reminders', 'This version of the app can’t show notifications. Update Grittt to use reminders.');
      return;
    }
    if (perm !== 'granted') {
      if (perm === 'denied') {
        Alert.alert('Notifications are off', 'Turn on notifications for Grittt in your phone settings, then set the reminder again.', [
          { text: 'Not now', style: 'cancel' },
          { text: 'Open settings', onPress: openSystemSettings },
        ]);
        return;
      }
      if (!(await askPermission())) return;
    }
    await setHabitReminder(habit!.id, time);
    track('habit_reminder_set', { hour: time.h, existing: !!existing });
    Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => {});
    onSaved();
    onClose();
  }

  async function remove() {
    await setHabitReminder(habit!.id, null);
    track('habit_reminder_removed');
    onSaved();
    onClose();
  }

  return (
    <Modal visible animationType="slide" presentationStyle={Platform.OS === 'ios' ? 'pageSheet' : undefined} onRequestClose={onClose}>
      <View style={[st.safe, { backgroundColor: theme.bg }]}>
        <View style={[st.header, { borderBottomColor: theme.border }]}>
          <TouchableOpacity onPress={onClose} hitSlop={10}><Text style={[st.headerBtn, { color: theme.textSecondary }]}>Cancel</Text></TouchableOpacity>
          <Text style={[st.headerTitle, { color: theme.text }]}>REMINDER</Text>
          <TouchableOpacity onPress={save} hitSlop={10}><Text style={[st.headerBtn, { color: theme.text, fontFamily: 'Inter_900Black', textAlign: 'right' }]}>Save</Text></TouchableOpacity>
        </View>

        <ScrollView contentContainerStyle={st.body}>
          <NotificationPreview title={line.title} body={line.body} clock={clock}
            action={canMarkDone ? 'Mark done ✓' : undefined} height={canMarkDone ? 178 : 158} />

          <Text style={[st.big, { color: theme.text }]}>{clockLabel(time)}</Text>
          <View style={st.stepRow}>
            <Step theme={theme} label="−1 h" onPress={() => pick(shift(time, -60))} />
            <Step theme={theme} label="−15 m" onPress={() => pick(shift(time, -15))} />
            <Step theme={theme} label="+15 m" onPress={() => pick(shift(time, 15))} />
            <Step theme={theme} label="+1 h" onPress={() => pick(shift(time, 60))} />
          </View>

          <View style={st.quick}>
            {QUICK.map(q => {
              const on = same(q, time);
              return (
                <TouchableOpacity key={`${q.h}:${q.m}`} onPress={() => pick(q)}
                  style={[st.chip, { borderColor: on ? theme.text : theme.border, backgroundColor: on ? theme.inverse : 'transparent' }]}>
                  <Text style={[st.chipText, { color: on ? theme.inverseText : theme.text }]}>{clockLabel(q)}</Text>
                </TouchableOpacity>
              );
            })}
          </View>

          <View style={[st.facts, { borderColor: theme.border }]}>
            <Fact theme={theme} icon="calendar-outline" text={dayText} />
            <Fact theme={theme} icon="checkmark-circle-outline" text="Skipped on days you've already done it." />
            {canMarkDone && <Fact theme={theme} icon="hand-left-outline" text="Tick it straight from the notification with Mark done." />}
          </View>

          {existing && (
            <TouchableOpacity onPress={remove} style={st.remove}>
              <Text style={[st.removeText, { color: theme.danger }]}>Turn off this reminder</Text>
            </TouchableOpacity>
          )}
        </ScrollView>
      </View>
    </Modal>
  );
}

function Step({ theme, label, onPress }: { theme: AppTheme; label: string; onPress: () => void }) {
  return (
    <TouchableOpacity onPress={onPress} style={[st.step, { borderColor: theme.border, backgroundColor: theme.card }]} activeOpacity={0.7}>
      <Text style={[st.stepText, { color: theme.text }]}>{label}</Text>
    </TouchableOpacity>
  );
}

function Fact({ theme, icon, text }: { theme: AppTheme; icon: any; text: string }) {
  return (
    <View style={st.fact}>
      <Ionicons name={icon} size={16} color={theme.textSecondary} />
      <Text style={[st.factText, { color: theme.textSecondary }]}>{text}</Text>
    </View>
  );
}

const st = StyleSheet.create({
  safe: { flex: 1, paddingTop: Platform.OS === 'android' ? 28 : 0 },
  header: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: 18, paddingVertical: 14, borderBottomWidth: StyleSheet.hairlineWidth },
  headerBtn: { fontFamily: 'Inter_700Bold', fontSize: 15, minWidth: 60 },
  headerTitle: { fontFamily: 'Inter_900Black', fontSize: 13, letterSpacing: 3 },
  body: { padding: 20, paddingBottom: 48 },
  big: { fontFamily: 'BricolageGrotesque_800ExtraBold', fontSize: 44, letterSpacing: -1, textAlign: 'center', marginTop: 22 },
  stepRow: { flexDirection: 'row', gap: 8, marginTop: 12 },
  step: { flex: 1, borderWidth: 1, borderRadius: 12, paddingVertical: 11, alignItems: 'center' },
  stepText: { fontFamily: 'Inter_700Bold', fontSize: 13 },
  quick: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginTop: 14, justifyContent: 'center' },
  chip: { borderWidth: 1, borderRadius: 999, paddingHorizontal: 14, paddingVertical: 8 },
  chipText: { fontFamily: 'Inter_700Bold', fontSize: 13 },
  facts: { borderTopWidth: 1, marginTop: 24, paddingTop: 16, gap: 12 },
  fact: { flexDirection: 'row', gap: 10, alignItems: 'flex-start' },
  factText: { flex: 1, fontFamily: 'Inter_500Medium', fontSize: 13.5, lineHeight: 19 },
  remove: { alignSelf: 'center', marginTop: 26, padding: 8 },
  removeText: { fontFamily: 'Inter_700Bold', fontSize: 14 },
});
