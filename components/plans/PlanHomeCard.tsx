import React from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { useRouter } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import Svg, { Circle } from 'react-native-svg';
import { Spot } from '../art/Spot';
import { artFor } from './planArt';
import type { AppTheme } from '../ThemeContext';
import type { PlanSummary } from '../../lib/api';

/**
 * Home entry for Plans: "Start a plan" when there isn't one, otherwise the running
 * plan at a glance — day N of M and how much of it was actually followed.
 * `plan` comes from useOpenPlan (undefined while loading).
 */
export function PlanHomeCard({ theme, plan }: { theme: AppTheme; plan: PlanSummary | null | undefined }) {
  const router = useRouter();

  if (plan === undefined) return null; // loading: don't flash the wrong card

  if (!plan) {
    return (
      <Pressable onPress={() => router.push('/plan/new' as any)}
        style={({ pressed }) => [st.card, { backgroundColor: theme.card, borderColor: theme.border, opacity: pressed ? 0.9 : 1 }]}>
        <Spot glyph="target" color={theme.accent} size={60} />
        <View style={{ flex: 1 }}>
          <Text style={[st.eyebrow, { color: theme.textSecondary }]}>PLANS</Text>
          <Text style={[st.title, { color: theme.text }]}>Fix one thing, properly</Text>
          <Text style={[st.sub, { color: theme.textSecondary }]}>Hair fall, sleep, skin… or paste advice from ChatGPT. We make it a routine.</Text>
        </View>
        <Ionicons name="chevron-forward" size={20} color={theme.textTertiary} />
      </Pressable>
    );
  }

  const art = artFor(plan.goal_family);
  const rate = plan.adherence.all.rate;
  const pct = rate == null ? null : Math.round(rate * 100);
  return (
    <Pressable onPress={() => router.push(`/plan/${plan.id}` as any)}
      style={({ pressed }) => [st.card, { backgroundColor: theme.card, borderColor: art.color + '55', opacity: pressed ? 0.9 : 1 }]}>
      <Spot glyph={art.glyph} color={art.color} size={60} />
      <View style={{ flex: 1 }}>
        <Text style={[st.eyebrow, { color: art.color }]}>
          {plan.title.toUpperCase()} · {plan.status === 'paused' ? 'PAUSED' : `DAY ${plan.day} OF ${plan.duration_days}`}
        </Text>
        <Text style={[st.title, { color: theme.text }]}>
          {pct == null ? 'Day one. Log your actions today.' : `${pct}% followed`}
        </Text>
        {plan.nextCheckpoint && (
          <Text style={[st.sub, { color: theme.textSecondary }]}>
            {/* Photo check-ins aren't built yet, so don't ask for day-0 photos the app can't take. */}
            {plan.nextCheckpoint.day === 0 ? 'First check-in: day 30' : `Next check-in: day ${plan.nextCheckpoint.day}`}
          </Text>
        )}
      </View>
      <Ring pct={pct ?? 0} color={art.color} track={theme.border} />
    </Pressable>
  );
}

function Ring({ pct, color, track }: { pct: number; color: string; track: string }) {
  const r = 18, c = 2 * Math.PI * r;
  return (
    <Svg width={44} height={44} viewBox="0 0 44 44">
      <Circle cx="22" cy="22" r={r} stroke={track} strokeWidth={4} fill="none" />
      <Circle cx="22" cy="22" r={r} stroke={color} strokeWidth={4} fill="none" strokeLinecap="round"
        strokeDasharray={`${(c * pct) / 100} ${c}`} transform="rotate(-90 22 22)" />
    </Svg>
  );
}

const st = StyleSheet.create({
  card: { flexDirection: 'row', alignItems: 'center', gap: 14, marginHorizontal: 16, marginBottom: 14, padding: 14, borderRadius: 20, borderWidth: 1 },
  eyebrow: { fontFamily: 'Inter_900Black', fontSize: 10, letterSpacing: 2 },
  title: { fontFamily: 'BricolageGrotesque_800ExtraBold', fontSize: 18, marginTop: 4 },
  sub: { fontFamily: 'Inter_500Medium', fontSize: 12.5, lineHeight: 17, marginTop: 3 },
});
