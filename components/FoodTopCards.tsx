// Top of the Food page: one card per mode.
//   Quick    — big bunny gauge, status heading, growing carrot, Quick/Detailed log buttons.
//   Detailed — compact bunny gauge with the score, status heading, protein/carbs/fat against the
//              user's targets, a tip for the macro furthest from its target, and the log buttons.
// The percentage everywhere is the day's food score (0–100).

import React from 'react';
import { Alert, Pressable, StyleSheet, Text, View } from 'react-native';
import { Ionicons, MaterialCommunityIcons } from '@expo/vector-icons';
import type { AppTheme } from './ThemeContext';
import type { FoodItem, MacroTargets } from '../lib/api';
import type { FoodSubmissionMode } from './FoodDetailedView';
import { summarizeNutrition } from '../lib/foodDetails';
import { BunnyCarrot, BunnyGauge } from './BunnyScoreGauge';
import { CarrotIcon } from './CarrotIcon';

const LOG_GREEN = '#1F4D2E';

// ── Status heading ──────────────────────────────────────────────────────────
type Status = { title: string; quickLine: string; color: string; trend: 'up' | 'flat' | 'down' };
export function foodStatus(score: number | null, theme: AppTheme): Status {
  if (score == null) return { title: 'No score yet', quickLine: 'Log your food to see how today is going', color: theme.textSecondary, trend: 'flat' };
  if (score >= 75) return { title: 'Crushing it!', quickLine: 'You’re on track with your food goals', color: theme.success, trend: 'up' };
  if (score >= 50) return { title: 'Building momentum', quickLine: 'You’re getting closer to your food goals', color: theme.warning, trend: 'up' };
  if (score >= 25) return { title: 'Wavering', quickLine: 'A few better choices will lift today', color: theme.warning, trend: 'flat' };
  if (score > 0) return { title: 'Below potential', quickLine: 'There’s still time to turn today around', color: theme.danger, trend: 'down' };
  return { title: 'Show up', quickLine: 'Answer today’s check-in to get started', color: theme.textSecondary, trend: 'flat' };
}
const TREND_ICON = { up: 'trending-up', flat: 'remove', down: 'trending-down' } as const;

function StatusBlock({ score, theme, line, align, compact = false }: { score: number | null; theme: AppTheme; line: string; align: 'center' | 'left'; compact?: boolean }) {
  const status = foodStatus(score, theme);
  return (
    <View style={{ alignItems: align === 'center' ? 'center' : 'flex-start' }} accessible accessibilityLabel={`${status.title}. ${line}`}>
      <Text style={[s.statusTitle, compact && s.statusTitleCompact, { color: status.color, textAlign: align }]} maxFontSizeMultiplier={1.3}>{status.title}</Text>
      {/* Icon nested in the text so it always sits right after the last word, even when the line wraps. */}
      <Text style={[s.statusLine, compact && s.statusLineCompact, { color: theme.textSecondary, textAlign: align, marginTop: 2 }]} maxFontSizeMultiplier={1.4}>
        {line}{'  '}<Ionicons name={TREND_ICON[status.trend]} size={compact ? 15 : 18} color={status.color} />
      </Text>
    </View>
  );
}

// ── Quick Log / Detailed Log ─────────────────────────────────────────────────
export function FoodLogButtons({ mode, onChange, disabled, theme }: { mode: FoodSubmissionMode; onChange: (m: FoodSubmissionMode) => void; disabled?: boolean; theme: AppTheme }) {
  const items = [
    { value: 'quick' as const, label: 'Quick Log', icon: 'flash' as const },
    { value: 'detailed' as const, label: 'Detailed Log', icon: 'list' as const },
  ];
  return (
    <View style={[s.logRow, { backgroundColor: theme.card, borderColor: theme.border }]} accessibilityRole="tablist" accessibilityLabel="Logging mode">
      {items.map(item => {
        const active = mode === item.value;
        const fg = active ? '#FFFFFF' : theme.isDark ? theme.text : LOG_GREEN;
        return (
          <Pressable
            key={item.value}
            onPress={() => onChange(item.value)}
            disabled={disabled}
            style={[s.logBtn, active && { backgroundColor: LOG_GREEN }]}
            accessibilityRole="tab"
            accessibilityLabel={item.label}
            accessibilityState={{ selected: active, disabled: !!disabled }}
          >
            <Ionicons name={item.icon} size={18} color={active ? '#D9F99D' : fg} />
            <Text style={[s.logText, { color: fg }]} maxFontSizeMultiplier={1.3}>{item.label}</Text>
          </Pressable>
        );
      })}
    </View>
  );
}

// ── Quick card ───────────────────────────────────────────────────────────────
export function QuickFoodCard({ score, theme, onPressBunny, buttons }: {
  score: number | null; theme: AppTheme; onPressBunny?: () => void; buttons: React.ReactNode;
}) {
  return (
    <View style={s.quick}>
      <View style={{ alignItems: 'center' }}>
        <BunnyGauge value={score} theme={theme} scale={1.2} onPressBunny={onPressBunny} />
      </View>
      <StatusBlock score={score} theme={theme} line={foodStatus(score, theme).quickLine} align="center" />
      <View style={{ marginTop: 6, marginBottom: 10 }}><BunnyCarrot value={score} /></View>
      <View style={{ marginHorizontal: 16 }}>{buttons}</View>
    </View>
  );
}

// ── Detailed card ────────────────────────────────────────────────────────────
const MACROS = [
  { key: 'protein', label: 'Protein', color: '#34A853', icon: 'arm-flex-outline', iconColor: '#1F7A3A', tip: 'Try paneer, tofu or Greek yogurt' },
  { key: 'carbs', label: 'Carbs', color: '#F5C02B', icon: 'barley', iconColor: '#E2A100', tip: 'Try oats, rice or a piece of fruit' },
  { key: 'fat', label: 'Fat', color: '#A78BDA', icon: 'water-outline', iconColor: '#7C5CC4', tip: 'Try nuts, seeds or avocado' },
] as const;

export function DetailedFoodCard({ score, theme, items, targets, onPressBunny, onTip, buttons }: {
  score: number | null; theme: AppTheme; items: FoodItem[]; targets: MacroTargets | null | undefined;
  onPressBunny?: () => void; onTip?: () => void; buttons: React.ReactNode;
}) {
  const totals = Object.fromEntries(summarizeNutrition(items).map(n => [n.key, n.value ?? 0])) as Record<string, number>;
  const macros = MACROS.map(m => {
    const value = Math.round(totals[m.key] ?? 0);
    const target = targets ? Math.round(targets[m.key]) : null;
    return { ...m, value, target, progress: target ? Math.min(1, value / target) : 0, remaining: target ? Math.max(0, target - value) : 0 };
  });
  // Tip: the macro furthest from its target (by share of the target still missing).
  const behind = macros.filter(m => m.target && m.remaining > 0).sort((a, b) => (b.remaining / b.target!) - (a.remaining / a.target!))[0];
  const pctText = score == null ? '—' : `${Math.round(score)}%`;
  const line = score == null ? 'Log food to see your progress' : `You’re ${Math.round(score)}% on track today`;

  return (
    <View style={[s.card, { backgroundColor: theme.card, borderColor: theme.border }]}>
      <View style={s.detailTop}>
        <View style={s.detailLeft}>
          <BunnyGauge value={score} theme={theme} scale={0.78} onPressBunny={onPressBunny} />
          <Text style={[s.bigPct, { color: theme.isDark ? theme.text : LOG_GREEN }]} maxFontSizeMultiplier={1.2}>{pctText}</Text>
          <Pressable
            onPress={() => Alert.alert('Nutrition goal', 'Your food score for the day, from your check-in and the food you log. Fill the arc by eating in line with your goals.')}
            style={s.goalRow}
            accessibilityRole="button"
            accessibilityLabel="About the nutrition goal"
            hitSlop={8}
          >
            <Text style={[s.goalLabel, { color: theme.textSecondary }]}>Nutrition Goal</Text>
            <Ionicons name="information-circle-outline" size={16} color={theme.textSecondary} />
          </Pressable>
        </View>

        <View style={s.detailRight}>
          <StatusBlock score={score} theme={theme} line={line} align="left" compact />
          <View style={[s.macroBox, { borderColor: theme.border, backgroundColor: theme.bg }]}>
            {macros.map((m, i) => (
              <View
                key={m.key}
                style={[s.macroCol, i > 0 && { borderLeftWidth: StyleSheet.hairlineWidth, borderLeftColor: theme.border }]}
                accessible
                accessibilityLabel={m.target ? `${m.label}: ${m.value} of ${m.target} grams` : `${m.label}: ${m.value} grams`}
              >
                <MaterialCommunityIcons name={m.icon} size={20} color={m.iconColor} />
                <Text style={[s.macroLabel, { color: theme.text }]} maxFontSizeMultiplier={1.2}>{m.label}</Text>
                <Text style={[s.macroValue, { color: theme.text }]} maxFontSizeMultiplier={1.2} numberOfLines={1} adjustsFontSizeToFit>
                  {m.target ? `${m.value}/${m.target}g` : `${m.value}g`}
                </Text>
                <View style={[s.track, { backgroundColor: theme.surface }]}>
                  <View style={[s.fill, { width: `${m.progress * 100}%`, backgroundColor: m.color }]} />
                </View>
              </View>
            ))}
          </View>
        </View>
      </View>

      {behind ? (
        <Pressable onPress={onTip} disabled={!onTip} style={[s.tip, { backgroundColor: theme.isDark ? theme.surface : '#EEF5E4' }]}
          accessibilityRole="button" accessibilityLabel={`Plus ${behind.remaining} grams ${behind.label.toLowerCase()} to hit your goal. ${behind.tip}.${onTip ? ' Opens add food.' : ''}`}>
          <CarrotIcon size={36} />
          <View style={[s.tipDivider, { backgroundColor: theme.border }]} />
          <View style={{ flex: 1 }}>
            <Text style={[s.tipTitle, { color: theme.isDark ? theme.text : LOG_GREEN }]} maxFontSizeMultiplier={1.3}>+{behind.remaining}g {behind.label.toLowerCase()} to hit your goal</Text>
            <Text style={[s.tipBody, { color: theme.textSecondary }]} maxFontSizeMultiplier={1.4}>{behind.tip}</Text>
          </View>
          {onTip && <Ionicons name="chevron-forward" size={20} color={theme.textSecondary} />}
        </Pressable>
      ) : targets && items.length > 0 ? (
        <View style={[s.tip, { backgroundColor: theme.isDark ? theme.surface : '#EEF5E4' }]} accessible>
          <CarrotIcon size={36} />
          <View style={[s.tipDivider, { backgroundColor: theme.border }]} />
          <View style={{ flex: 1 }}>
            <Text style={[s.tipTitle, { color: theme.isDark ? theme.text : LOG_GREEN }]}>Protein, carbs and fat goals hit</Text>
            <Text style={[s.tipBody, { color: theme.textSecondary }]}>Nice work. Keep it steady for the rest of the day.</Text>
          </View>
        </View>
      ) : null}

      <View style={{ marginTop: 14 }}>{buttons}</View>
    </View>
  );
}

const s = StyleSheet.create({
  quick:        { marginBottom: 16, gap: 6 },
  statusTitle:  { fontSize: 30, lineHeight: 36, fontFamily: 'BricolageGrotesque_800ExtraBold', letterSpacing: -0.5 },
  statusLine:   { fontSize: 14, lineHeight: 20, fontFamily: 'Inter_500Medium', flexShrink: 1 },
  statusTitleCompact: { fontSize: 25, lineHeight: 30 },
  statusLineCompact:  { fontSize: 12.5, lineHeight: 18 },

  logRow:       { flexDirection: 'row', padding: 5, borderRadius: 999, borderWidth: 1, gap: 6 },
  logBtn:       { flex: 1, minHeight: 48, borderRadius: 999, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8, paddingHorizontal: 10 },
  logText:      { fontSize: 15, fontFamily: 'Inter_700Bold' },

  card:         { marginHorizontal: 16, marginBottom: 18, padding: 16, borderRadius: 26, borderWidth: 1 },
  detailTop:    { flexDirection: 'row', gap: 12 },
  detailLeft:   { width: 142, alignItems: 'center' },
  detailRight:  { flex: 1, gap: 12, paddingTop: 6 },
  bigPct:       { fontSize: 30, lineHeight: 34, fontFamily: 'Inter_900Black', letterSpacing: -1, marginTop: -6 },
  goalRow:      { flexDirection: 'row', alignItems: 'center', gap: 4, minHeight: 28 },
  goalLabel:    { fontSize: 12, fontFamily: 'Inter_500Medium' },
  macroBox:     { flexDirection: 'row', borderWidth: 1, borderRadius: 16, paddingVertical: 10 },
  macroCol:     { flex: 1, alignItems: 'center', gap: 3, paddingHorizontal: 5 },
  macroLabel:   { fontSize: 12, fontFamily: 'Inter_700Bold' },
  macroValue:   { fontSize: 12, fontFamily: 'Inter_500Medium' },
  track:        { alignSelf: 'stretch', height: 6, borderRadius: 3, overflow: 'hidden', marginTop: 3 },
  fill:         { height: 6, borderRadius: 3 },

  tip:          { flexDirection: 'row', alignItems: 'center', gap: 12, borderRadius: 18, padding: 14, marginTop: 14 },
  tipDivider:   { width: 1, alignSelf: 'stretch' },
  tipTitle:     { fontSize: 15, lineHeight: 20, fontFamily: 'Inter_800ExtraBold' },
  tipBody:      { fontSize: 13, lineHeight: 18, fontFamily: 'Inter_500Medium', marginTop: 2 },
});
