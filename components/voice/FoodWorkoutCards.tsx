// Review cards for food and workouts heard in a voice check-in. Like the habit
// cards, nothing is written until CONFIRM; these only let the user fix the meal,
// the effort or the time and untick anything that was misheard. Saving goes
// through the same calls as logging by hand (Fuel → addItem, Strength → log),
// so the Fuel score, XP and weekly km all update the usual way.

import React from 'react';
import { StyleSheet, Text, TextInput, TouchableOpacity, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { fuel, strength, MealTime, VoiceFood, VoiceWorkout } from '../../lib/api';
import { EFFORTS } from '../../lib/effort';
import { MEAL_NAMES, mealForNow } from '../fuel/OneTapLog';
import type { AppTheme } from '../ThemeContext';

export type FoodDraft = VoiceFood & { include: boolean; mealTime: MealTime };
export type WorkoutDraft = VoiceWorkout & { include: boolean; effort: NonNullable<VoiceWorkout['effort']>; minutesText: string };

// A meal nobody named defaults to the one happening now; it's one tap to change.
export const toFoodDraft = (f: VoiceFood): FoodDraft => ({ ...f, include: true, mealTime: f.mealTime ?? mealForNow() });
export const toWorkoutDraft = (w: VoiceWorkout): WorkoutDraft =>
  ({ ...w, include: true, effort: w.effort ?? 'good', minutesText: w.durationMins == null ? '' : String(Math.round(w.durationMins)) });

/** Same item said twice ("two eggs… actually three") → the later one wins. */
export const foodKey = (f: { name: string }) => f.name.trim().toLowerCase();
/** A later turn fills in a workout's missing details ("How long?" → "30 minutes"). */
export const workoutKey = (w: { activity: string; activityKind: string | null }) => w.activityKind ?? w.activity.trim().toLowerCase();
export function mergeWorkout(prev: WorkoutDraft | undefined, next: VoiceWorkout): WorkoutDraft {
  if (!prev) return toWorkoutDraft(next);
  const filled = Object.fromEntries(Object.entries(next).filter(([, v]) => v != null && !(Array.isArray(v) && v.length === 0)));
  const merged = { ...prev, ...filled } as VoiceWorkout;
  return { ...toWorkoutDraft(merged), include: prev.include };
}

const MEALS: MealTime[] = ['morning', 'brunch', 'lunch', 'evening', 'dinner', 'snacks'];
const round = (n: number | null) => (n == null ? null : Math.round(n));

/** The writes for the ticked items, in the shape the review's job list expects. */
export function foodWorkoutJobs(token: string, date: string, foods: FoodDraft[], workouts: WorkoutDraft[]) {
  const jobs: Array<{ label: string; run: () => Promise<unknown> }> = [];
  for (const f of foods.filter(x => x.include)) {
    jobs.push({
      label: f.name,
      run: () => fuel.addItem(token, {
        date,
        // The portion goes in the name, as people type it by hand ("Roti (2 rotis)").
        name: f.portion && !/^1 serving$/i.test(f.portion) ? `${f.name} (${f.portion})` : f.name,
        mealTime: f.mealTime,
        calories: round(f.calories) ?? undefined,
        protein: round(f.protein) ?? undefined,
        carbs: round(f.carbs) ?? undefined,
        fat: round(f.fat) ?? undefined,
      }),
    });
  }
  for (const w of workouts.filter(x => x.include)) {
    const mins = Number(w.minutesText);
    const intensity = EFFORTS.find(e => e.key === w.effort)?.intensity ?? 6;
    jobs.push({
      label: w.activity,
      run: () => strength.log(token, {
        mode: 'detailed',
        date,
        category: w.category,
        activity: w.activity,
        ...(w.activityKind ? { activityKind: w.activityKind } : {}),
        ...(w.bodyPart ? { bodyPart: w.bodyPart } : {}),
        ...(Number.isFinite(mins) && mins > 0 ? { durationMins: mins } : {}),
        ...(w.distanceKm != null ? { distanceKm: w.distanceKm } : {}),
        intensity,
        ...(w.exercises.length ? { exercises: w.exercises.map(e => ({ name: e.name, sets: e.sets.map(s => ({ reps: s.reps, weight: s.weight ?? 0 })) })) } : {}),
        notes: 'Logged by voice',
      }),
    });
  }
  return jobs;
}

function Check({ on, theme, onPress }: { on: boolean; theme: AppTheme; onPress: () => void }) {
  return (
    <TouchableOpacity onPress={onPress} hitSlop={10}
      style={[f.check, { borderColor: on ? theme.accent : theme.borderStrong, backgroundColor: on ? theme.accent : 'transparent' }]}>
      {on && <Ionicons name="checkmark" size={13} color={theme.accentText} />}
    </TouchableOpacity>
  );
}

export function FoodCard({ draft, theme, onChange }: { draft: FoodDraft; theme: AppTheme; onChange: (p: Partial<FoodDraft>) => void }) {
  const macros = [
    draft.calories != null ? `≈ ${Math.round(draft.calories)} kcal` : null,
    draft.protein != null ? `${Math.round(draft.protein)} g protein` : null,
  ].filter(Boolean).join(' · ');
  return (
    <View style={[f.card, { backgroundColor: theme.card, borderColor: theme.border, opacity: draft.include ? 1 : 0.55 }]}>
      <View style={f.top}>
        <Check on={draft.include} theme={theme} onPress={() => onChange({ include: !draft.include })} />
        <View style={{ flex: 1 }}>
          <Text style={[f.name, { color: theme.text }]} numberOfLines={1}>{draft.name}</Text>
          <Text style={[f.sub, { color: theme.textSecondary }]} numberOfLines={1}>
            {draft.portion}{macros ? ` · ${macros}` : ''}
          </Text>
        </View>
      </View>
      {/* Fixed-height row that scrolls sideways would hide meals; six short chips wrap instead. */}
      <View style={f.chips}>
        {MEALS.map(m => {
          const on = draft.mealTime === m;
          return (
            <TouchableOpacity key={m} onPress={() => onChange({ mealTime: m })}
              style={[f.chip, { borderColor: on ? theme.text : theme.border, backgroundColor: on ? theme.text : 'transparent' }]}>
              <Text style={[f.chipText, { color: on ? theme.bg : theme.textSecondary }]}>{MEAL_NAMES[m]}</Text>
            </TouchableOpacity>
          );
        })}
      </View>
    </View>
  );
}

export function WorkoutCard({ draft, theme, onChange }: { draft: WorkoutDraft; theme: AppTheme; onChange: (p: Partial<WorkoutDraft>) => void }) {
  const bits = [
    draft.category === 'strength' ? (draft.bodyPart ? `Gym · ${draft.bodyPart}` : 'Gym') : draft.category === 'games' ? 'Sport' : null,
    draft.distanceKm != null ? `${draft.distanceKm} km` : null,
    draft.exercises.length ? `${draft.exercises.length} exercise${draft.exercises.length === 1 ? '' : 's'}` : null,
  ].filter(Boolean).join(' · ');
  return (
    <View style={[f.card, { backgroundColor: theme.card, borderColor: theme.border, opacity: draft.include ? 1 : 0.55 }]}>
      <View style={f.top}>
        <Check on={draft.include} theme={theme} onPress={() => onChange({ include: !draft.include })} />
        <View style={{ flex: 1 }}>
          <Text style={[f.name, { color: theme.text }]} numberOfLines={1}>{draft.activity}</Text>
          {!!bits && <Text style={[f.sub, { color: theme.textSecondary }]} numberOfLines={1}>{bits}</Text>}
        </View>
        <TextInput
          style={[f.minutes, { color: theme.text, borderColor: theme.border }]}
          value={draft.minutesText}
          onChangeText={t => onChange({ minutesText: t.replace(/[^0-9]/g, '').slice(0, 3) })}
          keyboardType="number-pad"
          placeholder="—"
          placeholderTextColor={theme.textTertiary}
          accessibilityLabel="Minutes"
        />
        <Text style={[f.sub, { color: theme.textSecondary, marginTop: 0 }]}>min</Text>
      </View>
      <View style={f.chips}>
        {EFFORTS.map(e => {
          const on = draft.effort === e.key;
          return (
            <TouchableOpacity key={e.key} onPress={() => onChange({ effort: e.key })}
              style={[f.chip, f.effort, { borderColor: on ? theme.text : theme.border, backgroundColor: on ? theme.text : 'transparent' }]}>
              <Text style={[f.chipText, { color: on ? theme.bg : theme.textSecondary }]}>{e.emoji} {e.label}</Text>
            </TouchableOpacity>
          );
        })}
      </View>
    </View>
  );
}

const f = StyleSheet.create({
  card:     { borderWidth: 1, borderRadius: 14, padding: 14, marginBottom: 10 },
  top:      { flexDirection: 'row', alignItems: 'center', gap: 10 },
  name:     { fontFamily: 'Inter_700Bold', fontSize: 15 },
  sub:      { fontFamily: 'Inter_500Medium', fontSize: 12, marginTop: 3 },
  check:    { width: 22, height: 22, borderRadius: 6, borderWidth: 1.5, alignItems: 'center', justifyContent: 'center' },
  chips:    { flexDirection: 'row', flexWrap: 'wrap', gap: 6, marginTop: 12 },
  chip:     { paddingHorizontal: 10, paddingVertical: 7, borderWidth: 1, borderRadius: 8 },
  effort:   { flexGrow: 1, alignItems: 'center' },
  chipText: { fontFamily: 'Inter_700Bold', fontSize: 11 },
  minutes:  { fontFamily: 'SpaceGrotesk_700Bold', fontSize: 16, minWidth: 44, textAlign: 'center', borderBottomWidth: 1, paddingVertical: 2 },
});
