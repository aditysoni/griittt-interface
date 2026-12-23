import React from 'react';
import Svg, { Defs, G, LinearGradient, Path, Polygon, Stop } from 'react-native-svg';
import { BG, GlyphArt, GlyphName, INK, Tier, TIERS } from './glyphs';

/**
 * A collectible badge: a hexagonal medal in a tier metal, ribbon tails behind,
 * the glyph in the middle. `locked` draws the same medal greyed out, so a
 * badge shelf shows what's still to earn.
 */
export function Medal({ glyph, tier = 'gold', size = 72, locked = false, id }: {
  glyph: GlyphName;
  tier?: Tier;
  size?: number;
  locked?: boolean;
  /** Unique per medal on screen — gradient ids are global in SVG. */
  id: string;
}) {
  const metal = locked ? '#55524C' : TIERS[tier];
  const gid = `medal-${id}`;
  return (
    <Svg width={size} height={size * 1.12} viewBox="0 0 100 112">
      <Defs>
        <LinearGradient id={gid} x1="0" y1="0" x2="1" y2="1">
          <Stop offset="0" stopColor={metal} stopOpacity="1" />
          <Stop offset="1" stopColor={metal} stopOpacity="0.55" />
        </LinearGradient>
      </Defs>
      {/* Ribbon tails */}
      <Polygon points="30,70 22,110 36,102 44,112 50,76" fill={metal} opacity={locked ? 0.35 : 0.7} />
      <Polygon points="70,70 78,110 64,102 56,112 50,76" fill={metal} opacity={locked ? 0.35 : 0.7} />
      {/* Outer hexagon in metal, inner in ink-black */}
      <Path d="M50 2 L91 25 V71 L50 94 L9 71 V25 Z" fill={`url(#${gid})`} />
      <Path d="M50 11 L83 30 V66 L50 85 L17 66 V30 Z" fill={BG} />
      <Path d="M50 11 L83 30 V66 L50 85 L17 66 V30 Z" fill="none" stroke={metal} strokeOpacity={0.5} strokeWidth={1.5} />
      <G transform="translate(25 23) scale(0.5)" opacity={locked ? 0.35 : 1}>
        <GlyphArt name={glyph} color={locked ? INK : metal} />
      </G>
    </Svg>
  );
}
