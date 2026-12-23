import React from 'react';
import { StyleSheet, Text, View } from 'react-native';
import Svg, { Circle, G } from 'react-native-svg';
import { BG, GlyphArt, GlyphName } from './glyphs';

/**
 * Spot illustration for empty states and small heroes: the glyph on a dark
 * disc with rings in the accent colour. The disc is dark in both app themes,
 * so it reads as a picture on either background.
 */
export function Spot({ glyph, color, size = 120 }: { glyph: GlyphName; color: string; size?: number }) {
  return (
    <Svg width={size} height={size} viewBox="0 0 120 120">
      <Circle cx="60" cy="60" r="58" fill={color} fillOpacity={0.1} />
      <Circle cx="60" cy="60" r="46" fill={BG} />
      <Circle cx="60" cy="60" r="46" fill="none" stroke={color} strokeOpacity={0.45} strokeWidth={1.5} />
      <Circle cx="60" cy="60" r="56" fill="none" stroke={color} strokeOpacity={0.2} strokeWidth={1.5} />
      <G transform="translate(32 32) scale(0.56)">
        <GlyphArt name={glyph} color={color} />
      </G>
    </Svg>
  );
}

/** Spot + a short headline + one encouraging line, centred. The standard empty state. */
export function EmptyArt({ glyph, color, title, body, textColor, subColor }: {
  glyph: GlyphName; color: string; title: string; body?: string; textColor: string; subColor: string;
}) {
  return (
    <View style={st.wrap}>
      <Spot glyph={glyph} color={color} size={112} />
      <Text style={[st.title, { color: textColor }]}>{title}</Text>
      {!!body && <Text style={[st.body, { color: subColor }]}>{body}</Text>}
    </View>
  );
}

const st = StyleSheet.create({
  wrap: { alignItems: 'center', paddingVertical: 28, paddingHorizontal: 24, gap: 6 },
  title: { fontFamily: 'Inter_900Black', fontSize: 15, letterSpacing: 0.3, marginTop: 10, textAlign: 'center' },
  body: { fontFamily: 'Inter_500Medium', fontSize: 13, lineHeight: 19, textAlign: 'center', maxWidth: 280 },
});
