import React, { useCallback, useEffect, useRef } from 'react';
import { Animated, StyleSheet, Text, View } from 'react-native';
import { useTheme } from './ThemeContext';
import { BunnyMascot } from './BunnyMascot';
import { CarrotIcon } from './CarrotIcon';
import { carrotLabel } from '../lib/carrots';

// How long the waving bunny stays up once it has loaded.
const SHOW_MS = 1000;
const FADE_MS = 250;
// If the Rive file never reports loaded, don't trap the user on the loader.
const FALLBACK_MS = 3000;

type Props = {
  carrots: number;
  onDone: () => void;
};

// Full-screen loader: the bunny waves, with the carrot count underneath.
export function BunnyLoader({ carrots, onDone }: Props) {
  const { theme } = useTheme();
  const opacity = useRef(new Animated.Value(1)).current;
  const finished = useRef(false);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);

  const finish = useCallback(() => {
    if (finished.current) return;
    finished.current = true;
    Animated.timing(opacity, { toValue: 0, duration: FADE_MS, useNativeDriver: true }).start(() => onDone());
  }, [opacity, onDone]);

  const startCountdown = useCallback(() => {
    if (timer.current) clearTimeout(timer.current);
    timer.current = setTimeout(finish, SHOW_MS);
  }, [finish]);

  useEffect(() => {
    timer.current = setTimeout(finish, FALLBACK_MS);
    return () => { if (timer.current) clearTimeout(timer.current); };
  }, [finish]);

  return (
    <Animated.View
      style={[StyleSheet.absoluteFill, s.root, { backgroundColor: theme.bg, opacity }]}
      accessibilityRole="progressbar"
      accessibilityLabel={`Loading. You have ${carrotLabel(carrots)}.`}
    >
      <BunnyMascot height={280} waveOnLoad onLoaded={startCountdown} />
      <View style={[s.pill, { backgroundColor: theme.card, borderColor: theme.border }]}>
        <CarrotIcon size={26} />
        <Text style={[s.count, { color: theme.text }]} maxFontSizeMultiplier={1.4}>
          {carrotLabel(carrots)}
        </Text>
      </View>
    </Animated.View>
  );
}

const s = StyleSheet.create({
  root:  { alignItems: 'center', justifyContent: 'center', gap: 20, zIndex: 10 },
  pill:  { flexDirection: 'row', alignItems: 'center', gap: 8, paddingVertical: 10, paddingHorizontal: 18, borderRadius: 999, borderWidth: 1 },
  count: { fontSize: 20, fontFamily: 'BricolageGrotesque_800ExtraBold' },
});
