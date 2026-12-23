// After saving a character: it pops up big over the screen, waves, flips, then
// zooms out and fades away. Tap anywhere to skip.

import React, { useEffect, useState } from 'react';
import { Modal, Pressable, StyleSheet, Text, useWindowDimensions } from 'react-native';
import Animated, {
  Easing, runOnJS, useAnimatedStyle, useReducedMotion, useSharedValue, withDelay, withSpring, withTiming,
} from 'react-native-reanimated';
import * as Haptics from 'expo-haptics';
import { AnimatedAvatar, type Move } from './AnimatedAvatar';
import type { AvatarPreset } from './presets';

const SCRIPT: { at: number; move: Move }[] = [
  { at: 380, move: 'wave' },
  { at: 1500, move: 'flip' },
];
const LEAVE_AT = 2500;

export function AvatarCelebration({ preset, onDone }: { preset: AvatarPreset | null; onDone: () => void }) {
  const { width } = useWindowDimensions();
  const reduceMotion = useReducedMotion();
  const size = Math.min(width * 0.72, 320);
  const [step, setStep] = useState(0);
  const scale = useSharedValue(0.3);
  const opacity = useSharedValue(0);
  const dim = useSharedValue(0);

  function leave() {
    dim.value = withTiming(0, { duration: 420 });
    opacity.value = withTiming(0, { duration: 420 });
    scale.value = withTiming(0.15, { duration: 450, easing: Easing.in(Easing.cubic) }, done => { if (done) runOnJS(onDone)(); });
  }

  useEffect(() => {
    if (!preset) return;
    setStep(0);
    scale.value = 0.3; opacity.value = 0; dim.value = 0;
    dim.value = withTiming(1, { duration: 220 });
    opacity.value = withTiming(1, { duration: 180 });
    scale.value = reduceMotion ? 1 : withSpring(1, { damping: 11, stiffness: 160 });
    Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => {});
    const timers = reduceMotion ? [] : SCRIPT.map((s, i) => setTimeout(() => setStep(i + 1), s.at));
    timers.push(setTimeout(leave, reduceMotion ? 1200 : LEAVE_AT));
    return () => timers.forEach(clearTimeout);
  }, [preset?.id]);

  const backdrop = useAnimatedStyle(() => ({ opacity: dim.value }));
  const figure = useAnimatedStyle(() => ({ opacity: opacity.value, transform: [{ scale: scale.value }] }));

  if (!preset) return null;
  return (
    <Modal transparent visible animationType="none" statusBarTranslucent onRequestClose={leave}>
      <Pressable style={StyleSheet.absoluteFill} onPress={leave} accessibilityRole="button" accessibilityLabel="Close">
        <Animated.View style={[StyleSheet.absoluteFill, st.dim, backdrop]} />
        <Animated.View style={[st.center, figure]} pointerEvents="none">
          <AnimatedAvatar preset={preset} size={size} bare play={step} move={step ? SCRIPT[step - 1].move : undefined} />
          <Text style={st.caption}>Say hi to {preset.label}!</Text>
        </Animated.View>
      </Pressable>
    </Modal>
  );
}

const st = StyleSheet.create({
  dim:     { backgroundColor: 'rgba(8,10,14,0.55)' },
  center:  { flex: 1, alignItems: 'center', justifyContent: 'center' },
  caption: { marginTop: 14, color: '#FFFFFF', fontFamily: 'Inter_900Black', fontSize: 20, letterSpacing: -0.3 },
});
