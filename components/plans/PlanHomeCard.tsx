import React, { useCallback, useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { useFocusEffect, useRouter } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import Svg, { Circle } from 'react-native-svg';
import { Spot } from '../art/Spot';
import { artFor } from './planArt';
import type { AppTheme } from '../ThemeContext';
import { plans, PlanSummary } from '../../lib/api';
import { useAuth } from '../../lib/auth';

/**
 * Home entry for Plans: "Start a plan" when there isn't one, otherwise the running
 * plan at a glance — day N of M and how much of it was actually followed.
 * Refreshes whenever home comes back into focus (e.g. after creating a plan).
 */
export function PlanHomeCard({ theme }: { theme: AppTheme }) {
  const router = useRouter();
  const { token } = useAuth();
  const [plan, setPlan] = useState<PlanSummary | null | undefined>(undefined);

  useFocusEffect(useCallback(() => {
    if (!token) return;
    let alive = true;
    plans.list(token)
      .then(list => { if (alive) setPlan(list.find(p => p.status === 'active' || p.status === 'paused') ?? null); })
      .catch(() => { if (alive) setPlan(null); });
    return () => { alive = false; };
  }, [token]));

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
    <View style={[st.card, { backgroundColor: theme.card, borderColor: art.color + '55' }]}>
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
            {plan.nextCheckpoint.day === 0 ? 'Take your day-0 photos to start the record' : `Next check-in: day ${plan.nextCheckpoint.day}`}
          </Text>
        )}
      </View>
      <Ring pct={pct ?? 0} color={art.color} track={theme.border} />
    </View>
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
