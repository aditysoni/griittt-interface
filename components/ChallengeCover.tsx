import React from 'react';
import { StyleSheet, Text, View } from 'react-native';
import Svg, { Circle, Defs, G, Line, LinearGradient, Rect, Stop } from 'react-native-svg';
import { BG, GlyphArt, GlyphName, INK } from './art/glyphs';

/**
 * Poster-style cover art for a challenge: a dark panel lit by the challenge's
 * theme colour, rings, and a bold line-drawn motif picked from the title
 * ("No Alcohol" → a glass, struck through). Pure vector, so it's sharp at any
 * size, costs nothing to ship, and every card matches the others.
 *
 * Always dark, in both app themes — like album art, it reads as an image.
 */

type Motif = Extract<GlyphName,
  'book' | 'glass' | 'journal' | 'phone' | 'burger' | 'egg' | 'shower'
  | 'runner' | 'dumbbell' | 'moon' | 'heart' | 'chart' | 'peak'>;

const KEYWORDS: [RegExp, Motif][] = [
  [/alcohol|drink|beer|wine|sober/, 'glass'],
  [/learn|study|read|book|course/, 'book'],
  [/journal|writ|diary/, 'journal'],
  [/phone|digital|screen|social|detox|scroll/, 'phone'],
  [/junk|sugar|fast food|soda|sweet/, 'burger'],
  [/protein|egg|diet|meal|macro|eat/, 'egg'],
  [/cold|shower|ice/, 'shower'],
  [/sleep|bed|wake|early|night/, 'moon'],
  [/gym|lift|strength|push|pull|weights/, 'dumbbell'],
  [/run|walk|step|activ|cardio|move|sport/, 'runner'],
];

/** Fallback by theme when the title doesn't name anything drawable. */
const BY_THEME: Record<string, Motif> = {
  physical: 'dumbbell', health: 'heart', career: 'chart', lifestyle: 'peak',
};

export function motifFor(title: string, themeKey: string): Motif {
  const t = title.toLowerCase();
  return KEYWORDS.find(([re]) => re.test(t))?.[1] ?? BY_THEME[themeKey] ?? 'peak';
}

/** "No Alcohol", "Digital Detox" — challenges about NOT doing something get struck through. */
export function isAbstain(title: string, habitCategory?: string) {
  return habitCategory === 'control' || /^(no|quit|stop|zero)\b|detox/i.test(title.trim());
}

export function ChallengeCover({ title, themeKey, color, durationDays, habitCategory, width, height = 120, radius = 14 }: {
  title: string;
  themeKey: string;
  /** The theme's accent colour. */
  color: string;
  durationDays: number;
  habitCategory?: string;
  width: number;
  height?: number;
  radius?: number;
}) {
  const motif = motifFor(title, themeKey);
  const strike = isAbstain(title, habitCategory);
  // The motif sits in a 100×100 box on the right; scale it to the cover's height.
  const s = (height - 20) / 100;
  const mx = width - 100 * s - 14;
  const my = 10;
  const cx = mx + 50 * s;
  const cy = my + 50 * s;
  const gid = `g-${themeKey}`;

  return (
    <View style={[st.wrap, { width, height, borderRadius: radius }]}>
      <Svg width={width} height={height}>
        <Defs>
          <LinearGradient id={gid} x1="0" y1="0" x2="1" y2="1">
            <Stop offset="0" stopColor={BG} stopOpacity="1" />
            <Stop offset="1" stopColor={color} stopOpacity="0.55" />
          </LinearGradient>
        </Defs>
        <Rect x="0" y="0" width={width} height={height} fill={BG} />
        <Rect x="0" y="0" width={width} height={height} fill={`url(#${gid})`} />

        {/* Rings behind the motif */}
        {[34, 54, 76, 100].map((r, i) => (
          <Circle key={r} cx={cx} cy={cy} r={r * s} stroke={color} strokeWidth={1.5}
            strokeOpacity={0.35 - i * 0.07} fill="none" />
        ))}
        <Circle cx={cx} cy={cy} r={34 * s} fill={color} fillOpacity={0.18} />

        {/* Fine diagonal hatching, bottom-left */}
        {Array.from({ length: 9 }, (_, i) => (
          <Line key={i} x1={i * 14 - 40} y1={height} x2={i * 14 + 10} y2={height - 50}
            stroke={INK} strokeOpacity={0.06} strokeWidth={1.5} />
        ))}

        <G transform={`translate(${mx} ${my}) scale(${s})`}>
          <GlyphArt name={motif} color={color} />
          {strike && (
            <Line x1="14" y1="86" x2="86" y2="14" stroke={color} strokeWidth={9} strokeLinecap="round" />
          )}
        </G>
      </Svg>

      <View style={st.label} pointerEvents="none">
        <Text style={st.days}>{durationDays}</Text>
        <Text style={[st.unit, { color }]}>DAYS</Text>
      </View>
    </View>
  );
}

const st = StyleSheet.create({
  wrap: { overflow: 'hidden', backgroundColor: BG },
  label: { position: 'absolute', left: 14, bottom: 10 },
  days: { color: INK, fontFamily: 'SpaceGrotesk_700Bold', fontSize: 40, lineHeight: 42, letterSpacing: -1 },
  unit: { fontFamily: 'Inter_900Black', fontSize: 10, letterSpacing: 3 },
});
