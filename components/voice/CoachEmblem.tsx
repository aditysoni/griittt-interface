import React from 'react';
import { ActivityIndicator, StyleSheet, View } from 'react-native';
import Svg, { Circle, G } from 'react-native-svg';
import { BG, GlyphArt, GlyphName, INK, TIERS } from '../art/glyphs';

/** Warm brass for the coach's own voice: distinct from the lime that means "your turn". */
export const COACH_WARM = TIERS.gold;
const IDLE = '#8C877C';

type EmblemPhase = 'starting' | 'speaking' | 'listening' | 'thinking' | 'idle' | 'review';

/**
 * The coach's face on the call screen. Same hand as the art kit's Spot (glyph on a
 * dark disc with rings) so it reads as part of the illustration family, but the
 * glyph tells you whose turn it is: the whistle while the coach talks, the mic in
 * accent while you do. The disc is always dark, so it holds up on both app themes.
 */
export function CoachEmblem({ phase, accent, size }: { phase: EmblemPhase; accent: string; size: number }) {
  const busy = phase === 'thinking' || phase === 'starting';
  const glyph: GlyphName = phase === 'speaking' || busy ? 'whistle' : 'mic';
  const color = phase === 'speaking' ? COACH_WARM : phase === 'listening' ? accent : IDLE;

  return (
    <View style={{ width: size, height: size }}>
      <Svg width={size} height={size} viewBox="0 0 120 120">
        <Circle cx="60" cy="60" r="59" fill={color} fillOpacity={0.14} />
        <Circle cx="60" cy="60" r="50" fill={BG} />
        <Circle cx="60" cy="60" r="50" fill="none" stroke={color} strokeOpacity={0.55} strokeWidth={1.5} />
        <Circle cx="60" cy="60" r="56" fill="none" stroke={color} strokeOpacity={0.25} strokeWidth={1} />
        {/* Faint inner ring: gives the disc depth without competing with the glyph. */}
        <Circle cx="60" cy="60" r="42" fill="none" stroke={INK} strokeOpacity={0.06} strokeWidth={1} />
        {/* While the coach is thinking the whistle sits back as a watermark under the spinner. */}
        <G transform="translate(30 30) scale(0.6)" opacity={busy ? 0.18 : 1}>
          <GlyphArt name={glyph} color={color} />
        </G>
      </Svg>
      {busy && (
        <View style={[StyleSheet.absoluteFill, s.center]}>
          <ActivityIndicator color={INK} />
        </View>
      )}
    </View>
  );
}

const s = StyleSheet.create({
  center: { alignItems: 'center', justifyContent: 'center' },
});
