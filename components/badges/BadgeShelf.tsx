import React from 'react';
import { Dimensions, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useShareCard } from '../ShareCard';
import { Medal } from '../art/Medal';
import { GlyphName, TIERS } from '../art/glyphs';
import type { AppTheme } from '../ThemeContext';
import {
  STREAK_MILESTONES, daysToNextMilestone, earnedMilestone, earnedMilestones, isMilestoneEarned,
  nextMilestone, tierForLevel,
} from './milestones';

export type LevelInfo = {
  key: string;
  domain: string;            // e.g. 'PHYSICAL'
  glyph: GlyphName;
  levelIndex: number;
  levelName: string;
  totalXP: number;
  pct: number;               // 0..1 progress to the next level
};

// Card sits at marginHorizontal 16 with 12px inner padding; six columns share
// what's left. Capped so medals don't balloon on tablets.
const COLS = STREAK_MILESTONES.length;
const COL_W = (Dimensions.get('window').width - 32 - 24) / COLS;
const MEDAL = Math.min(56, Math.floor(COL_W - 8));

/** YOU tab trophy case: streak badges (earned vs still to earn) + level medals. */
export function BadgeShelf({ current, best, levels, theme }: {
  current: number;
  best: number;
  levels: LevelInfo[];
  theme: AppTheme;
}) {
  const earned = earnedMilestones(best).length;
  const top    = earnedMilestone(best);
  const card   = useShareCard();

  // Share the highest badge earned — the moment people actually want to post.
  function shareTop() {
    if (!top) return;
    card.share(
      { variant: 'streak', title: top.name, color: TIERS[top.tier], glyph: top.glyph, tier: top.tier,
        bigNumber: best, bigNumberLabel: 'DAY STREAK', subtitle: `${best} days straight on Grittt.` },
      { message: `🔥 ${best}-day streak on Grittt. ${top.name} badge unlocked.`, title: top.name },
    );
  }
  const next   = nextMilestone(best);
  const toGo   = daysToNextMilestone(current, best);
  const pct    = next ? Math.min(1, current / next.days) : 1;
  const barColor = next ? TIERS[next.tier] : TIERS.elite;

  const hint = !next
    ? 'Six for six. Very few people ever get here.'
    : current === 0 && best === 0
      ? 'Log one habit today to start. Three days in a row earns your first badge.'
      : current === 0
        ? 'Streak reset — your badges stay. Log today to start the climb back.'
        : `Day ${current} of ${next.days}. Don't break the chain.`;

  return (
    <View style={[st.card, { backgroundColor: theme.card, borderColor: theme.border }]}>
      {/* Header: title + count | best streak */}
      <View style={st.header}>
        <View>
          <Text style={[st.eyebrow, { color: theme.textSecondary }]}>TROPHY CASE</Text>
          <View style={st.countRow}>
            <Text style={[st.count, { color: theme.text }]}>{earned}</Text>
            <Text style={[st.countOf, { color: theme.textTertiary }]}> / {COLS} EARNED</Text>
          </View>
        </View>
        <View style={{ alignItems: 'flex-end' }}>
          <Text style={[st.eyebrow, { color: theme.textSecondary }]}>BEST STREAK</Text>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
            <Text style={[st.best, { color: theme.text }]}>{best} {best === 1 ? 'DAY' : 'DAYS'}</Text>
            {top && (
              <TouchableOpacity onPress={shareTop} hitSlop={10} accessibilityLabel={`Share your ${top.name} badge`}>
                <Ionicons name="share-outline" size={17} color={theme.textSecondary} />
              </TouchableOpacity>
            )}
          </View>
        </View>
      </View>
      {card.element}

      {/* Medal row */}
      <View style={st.shelf}>
        {STREAK_MILESTONES.map(m => {
          const got    = isMilestoneEarned(m, best);
          const isNext = next?.days === m.days;
          return (
            <View key={m.days} style={st.col}>
              <Medal glyph={m.glyph} tier={m.tier} size={MEDAL} locked={!got} id={`shelf-${m.days}`} />
              <Text style={[st.colLabel, {
                color: got || isNext ? theme.text : theme.textTertiary,
                fontFamily: got ? 'SpaceGrotesk_700Bold' : 'Inter_500Medium',
              }]}>{m.days}D</Text>
              {/* Dot marks the one you're working towards */}
              <View style={[st.dot, { backgroundColor: isNext ? TIERS[m.tier] : 'transparent' }]} />
            </View>
          );
        })}
      </View>

      {/* Next badge hint + progress of the current run towards it */}
      <View style={[st.footer, { borderTopColor: theme.border }]}>
        <View style={st.hintTop}>
          <Text style={[st.eyebrow, { color: theme.textSecondary, flex: 1 }]} numberOfLines={1}>
            {next ? `NEXT · ${next.name}` : 'ALL BADGES EARNED'}
          </Text>
          {toGo != null && (
            <Text style={[st.toGo, { color: theme.text }]}>
              IN {toGo} {toGo === 1 ? 'DAY' : 'DAYS'}
            </Text>
          )}
        </View>
        <View style={[st.track, { backgroundColor: theme.surfaceStrong }]}>
          <View style={[st.fill, { width: `${Math.max(pct > 0 ? 3 : 0, pct * 100)}%`, backgroundColor: barColor }]} />
        </View>
        <Text style={[st.hint, { color: theme.textSecondary }]}>{hint}</Text>
      </View>

      {/* Level medals, one per domain */}
      {levels.length > 0 && (
        <View style={[st.levels, { borderTopColor: theme.border }]}>
          {levels.map((l, i) => (
            <View key={l.key} style={[st.levelCell, i < levels.length - 1 && { borderRightWidth: 1, borderRightColor: theme.border }]}>
              <Medal glyph={l.glyph} tier={tierForLevel(l.levelIndex)} size={34} id={`level-${l.key}`} />
              <View style={{ flex: 1, gap: 3 }}>
                <Text style={[st.levelDomain, { color: theme.textSecondary }]} numberOfLines={1}>
                  {l.domain} · LV {l.levelIndex + 1}
                </Text>
                <Text style={[st.levelName, { color: theme.text }]} numberOfLines={1}>{l.levelName.toUpperCase()}</Text>
                <View style={[st.lvlTrack, { backgroundColor: theme.surfaceStrong }]}>
                  <View style={[st.fill, { width: `${Math.round(l.pct * 100)}%`, backgroundColor: TIERS[tierForLevel(l.levelIndex)] }]} />
                </View>
                <Text style={[st.levelXP, { color: theme.textTertiary }]}>{l.totalXP.toLocaleString('en-US')} XP</Text>
              </View>
            </View>
          ))}
        </View>
      )}
    </View>
  );
}

const st = StyleSheet.create({
  card:       { marginHorizontal: 16, marginTop: 12, borderWidth: 1, borderRadius: 20, overflow: 'hidden' },
  header:     { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'flex-start', padding: 16, paddingBottom: 14 },
  eyebrow:    { fontFamily: 'Inter_700Bold', fontSize: 10, letterSpacing: 2 },
  countRow:   { flexDirection: 'row', alignItems: 'baseline', marginTop: 4 },
  count:      { fontFamily: 'SpaceGrotesk_700Bold', fontSize: 22 },
  countOf:    { fontFamily: 'Inter_700Bold', fontSize: 10, letterSpacing: 1.5 },
  best:       { fontFamily: 'SpaceGrotesk_700Bold', fontSize: 17, marginTop: 4 },
  shelf:      { flexDirection: 'row', paddingHorizontal: 12, paddingBottom: 12 },
  col:        { flex: 1, alignItems: 'center', gap: 6 },
  colLabel:   { fontSize: 10, letterSpacing: 1 },
  dot:        { width: 4, height: 4, borderRadius: 2, marginTop: -2 },
  footer:     { borderTopWidth: 1, padding: 16, gap: 10 },
  hintTop:    { flexDirection: 'row', alignItems: 'center', gap: 12 },
  toGo:       { fontFamily: 'SpaceGrotesk_700Bold', fontSize: 12, letterSpacing: 1 },
  track:      { height: 4, borderRadius: 2, overflow: 'hidden' },
  fill:       { height: '100%', borderRadius: 2 },
  hint:       { fontFamily: 'Inter_500Medium', fontSize: 12.5, lineHeight: 18 },
  levels:     { flexDirection: 'row', borderTopWidth: 1 },
  levelCell:  { flex: 1, flexDirection: 'row', alignItems: 'center', gap: 10, paddingVertical: 14, paddingHorizontal: 14 },
  levelDomain:{ fontFamily: 'Inter_700Bold', fontSize: 8, letterSpacing: 2 },
  levelName:  { fontFamily: 'Inter_900Black', fontSize: 13, letterSpacing: 0.5 },
  lvlTrack:   { height: 3, borderRadius: 2, overflow: 'hidden', marginTop: 2 },
  levelXP:    { fontFamily: 'SpaceGrotesk_700Bold', fontSize: 10 },
});
