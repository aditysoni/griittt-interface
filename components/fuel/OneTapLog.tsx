// One-tap food logging for the Fuel tab: "Eat again" chips for foods you have
// often, and "Same as yesterday" to copy a whole meal. Both log straight away
// (no form) into the meal picked in the WHEN row; the screen shows an Undo bar.

import React from 'react';
import { ActivityIndicator, ScrollView, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import type { FoodItem, MealTime, RecentFood } from '../../lib/api';

export const MEAL_NAMES: Record<MealTime, string> = {
  morning: 'breakfast', brunch: 'brunch', lunch: 'lunch',
  evening: 'evening snack', dinner: 'dinner', snacks: 'snacks',
};

/** The meal you're most likely logging right now, from the time of day. */
export function mealForNow(d = new Date()): MealTime {
  const h = d.getHours() + d.getMinutes() / 60;
  if (h < 10.5) return 'morning';
  if (h < 12) return 'brunch';
  if (h < 15.5) return 'lunch';
  if (h < 18.5) return 'evening';
  if (h < 22.5) return 'dinner';
  return 'snacks';
}

const kcal = (items: { calories: number | null }[]) =>
  Math.round(items.reduce((a, i) => a + (Number(i.calories) || 0), 0));

function macroLine(f: FoodItem) {
  const parts: string[] = [];
  if (f.calories != null) parts.push(`${Math.round(Number(f.calories))} kcal`);
  if (f.protein != null && Number(f.protein) > 0) parts.push(`${Math.round(Number(f.protein))} g protein`);
  return parts.join(' · ') || 'no macros';
}

export function OneTapLog({ theme, mealTime, recent, todayItems, yesterdayItems, busy, onEatAgain, onCopy }: {
  theme: any;
  mealTime: MealTime;
  recent: RecentFood[];
  todayItems: FoodItem[];
  yesterdayItems: FoodItem[];
  busy: string | null;                       // id of the chip being logged, or 'copy'
  onEatAgain: (food: RecentFood) => void;
  onCopy: (mealTime?: MealTime) => void;     // undefined = the whole day
}) {
  // Foods you usually have at this meal first, then the rest by how often.
  const chips = React.useMemo(() => {
    const atMeal = recent.filter(f => f.usualMeal === mealTime);
    const rest = recent.filter(f => f.usualMeal !== mealTime);
    return [...atMeal, ...rest].slice(0, 10);
  }, [recent, mealTime]);

  // Offer to repeat yesterday's version of this meal when today's is still empty;
  // on an empty day, offer the whole of yesterday instead.
  const yMeal = yesterdayItems.filter(i => i.mealTime === mealTime);
  const todayHasMeal = todayItems.some(i => i.mealTime === mealTime);
  const copy = todayItems.length === 0 && yesterdayItems.length > 0 && yMeal.length === 0
    ? { meal: undefined, items: yesterdayItems, title: 'Repeat all of yesterday' }
    : yMeal.length > 0 && !todayHasMeal
      ? { meal: mealTime, items: yMeal, title: `Same as yesterday's ${MEAL_NAMES[mealTime]}` }
      : null;

  if (chips.length === 0 && !copy) return null;

  return (
    <View style={st.wrap}>
      {copy && (
        <TouchableOpacity
          style={[st.copy, { backgroundColor: theme.card, borderColor: theme.border, opacity: busy ? 0.6 : 1 }]}
          onPress={() => onCopy(copy.meal)}
          disabled={!!busy}
          activeOpacity={0.75}
        >
          <View style={[st.copyIcon, { backgroundColor: theme.surface }]}>
            {busy === 'copy'
              ? <ActivityIndicator size="small" color={theme.text} />
              : <Ionicons name="repeat" size={18} color={theme.text} />}
          </View>
          <View style={{ flex: 1 }}>
            <Text style={[st.copyTitle, { color: theme.text, fontFamily: 'Inter_700Bold' }]} numberOfLines={1}>{copy.title}</Text>
            <Text style={[st.copySub, { color: theme.textSecondary, fontFamily: 'Inter_500Medium' }]} numberOfLines={1}>
              {copy.items.length === 1 ? copy.items[0].name : `${copy.items[0].name} + ${copy.items.length - 1} more`} · {kcal(copy.items)} kcal
            </Text>
          </View>
          <Ionicons name="add-circle" size={24} color={theme.accent} />
        </TouchableOpacity>
      )}

      {chips.length > 0 && (
        <>
          <Text style={[st.label, { color: theme.textSecondary, fontFamily: 'Inter_700Bold' }]}>EAT AGAIN · ONE TAP</Text>
          <ScrollView horizontal showsHorizontalScrollIndicator={false} style={st.row} contentContainerStyle={st.rowContent}>
            {chips.map(f => (
              <TouchableOpacity
                key={f.id}
                style={[st.chip, { backgroundColor: theme.card, borderColor: theme.border, opacity: busy && busy !== f.id ? 0.6 : 1 }]}
                onPress={() => onEatAgain(f)}
                disabled={!!busy}
                activeOpacity={0.75}
                accessibilityLabel={`Log ${f.name} again, ${macroLine(f)}`}
              >
                <View style={{ maxWidth: 150 }}>
                  <Text style={[st.chipName, { color: theme.text, fontFamily: 'Inter_700Bold' }]} numberOfLines={1}>{f.name}</Text>
                  <Text style={[st.chipSub, { color: theme.textSecondary, fontFamily: 'Inter_500Medium' }]} numberOfLines={1}>{macroLine(f)}</Text>
                </View>
                {busy === f.id
                  ? <ActivityIndicator size="small" color={theme.text} />
                  : <Ionicons name="add" size={18} color={theme.accent} />}
              </TouchableOpacity>
            ))}
          </ScrollView>
        </>
      )}
    </View>
  );
}

/** "Added to lunch · Undo" bar, shown for a few seconds after a one-tap log. */
export function UndoBar({ theme, text, onUndo }: { theme: any; text: string; onUndo: () => void }) {
  return (
    <View style={[st.undo, { backgroundColor: theme.text }]}>
      <Ionicons name="checkmark-circle" size={16} color={theme.bg} />
      <Text style={[st.undoText, { color: theme.bg, fontFamily: 'Inter_700Bold' }]} numberOfLines={1}>{text}</Text>
      <TouchableOpacity onPress={onUndo} hitSlop={10}>
        <Text style={[st.undoBtn, { color: theme.bg, fontFamily: 'Inter_900Black' }]}>UNDO</Text>
      </TouchableOpacity>
    </View>
  );
}

const st = StyleSheet.create({
  wrap:       { marginBottom: 8 },
  label:      { fontSize: 8, letterSpacing: 2.5, marginHorizontal: 16, marginBottom: 10 },
  // Fixed height + no shrinking, so the chip row can't collapse inside the scroll view.
  row:        { height: 58, flexGrow: 0, flexShrink: 0, marginBottom: 14 },
  rowContent: { paddingHorizontal: 16, gap: 8, alignItems: 'center' },
  chip:       { height: 54, flexDirection: 'row', alignItems: 'center', gap: 10, paddingHorizontal: 12, borderWidth: 1, borderRadius: 12 },
  chipName:   { fontSize: 13 },
  chipSub:    { fontSize: 10, marginTop: 2 },
  copy:       { flexDirection: 'row', alignItems: 'center', gap: 12, marginHorizontal: 16, marginBottom: 14, padding: 12, borderWidth: 1, borderRadius: 14 },
  copyIcon:   { width: 36, height: 36, borderRadius: 10, alignItems: 'center', justifyContent: 'center' },
  copyTitle:  { fontSize: 14 },
  copySub:    { fontSize: 11, marginTop: 2 },
  undo:       { flexDirection: 'row', alignItems: 'center', gap: 8, marginHorizontal: 16, marginBottom: 12, paddingHorizontal: 14, paddingVertical: 11, borderRadius: 12 },
  undoText:   { flex: 1, fontSize: 13 },
  undoBtn:    { fontSize: 12, letterSpacing: 1 },
});
