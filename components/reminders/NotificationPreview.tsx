// An animated "this is what you'll get": a phone lock screen where the
// reminder banner slides down, the bell rings, then it slides away and repeats.
// Shown where reminders are set up, with the real wording, so nobody has to
// guess what a reminder looks like. Still (banner shown) with Reduce Motion.

import React, { useEffect } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { Image } from 'expo-image';
import { Ionicons } from '@expo/vector-icons';
import Animated, {
  cancelAnimation, Easing, useAnimatedStyle, useReducedMotion, useSharedValue,
  withDelay, withRepeat, withSequence, withSpring, withTiming,
} from 'react-native-reanimated';

const ICON = require('../../assets/icon.png');

export function NotificationPreview({ title, body, clock, action, height = 150 }: {
  title: string;
  body: string;
  /** The time shown big on the lock screen, e.g. "6:00". */
  clock: string;
  /** Button text under the banner, e.g. "Mark done ✓". */
  action?: string;
  height?: number;
}) {
  const reduce = useReducedMotion();
  const drop = useSharedValue(reduce ? 1 : 0);   // 0 = above the screen, 1 = in place
  const ring = useSharedValue(0);

  useEffect(() => {
    if (reduce) { drop.value = 1; return; }
    drop.value = withRepeat(withSequence(
      withDelay(500, withSpring(1, { damping: 14, stiffness: 140 })),
      withDelay(2600, withTiming(0, { duration: 320, easing: Easing.in(Easing.cubic) })),
      withTiming(0, { duration: 700 }),
    ), -1, false);
    ring.value = withRepeat(withSequence(
      withDelay(800, withTiming(1, { duration: 90 })),
      withTiming(-1, { duration: 120 }), withTiming(1, { duration: 120 }),
      withTiming(-1, { duration: 120 }), withTiming(0, { duration: 90 }),
      withDelay(2900, withTiming(0, { duration: 1 })),
    ), -1, false);
    return () => { cancelAnimation(drop); cancelAnimation(ring); };
  }, [reduce]);

  const banner = useAnimatedStyle(() => ({
    opacity: Math.min(1, drop.value * 1.6),
    transform: [{ translateY: (drop.value - 1) * 90 }, { scale: 0.94 + 0.06 * drop.value }],
  }));
  const bell = useAnimatedStyle(() => ({ transform: [{ rotate: `${ring.value * 18}deg` }] }));

  return (
    <View style={[st.phone, { height }]} accessible accessibilityLabel={`Preview: ${title}. ${body}`}>
      <View style={st.notch} />
      <Text style={st.clock}>{clock}</Text>
      <Animated.View style={[st.banner, banner]}>
        <View style={st.bannerHead}>
          <Image source={ICON} style={st.icon} />
          <Text style={st.app}>GRITTT</Text>
          <Animated.View style={bell}><Ionicons name="notifications" size={11} color="rgba(255,255,255,0.7)" /></Animated.View>
          <Text style={st.now}>now</Text>
        </View>
        <Text style={st.title} numberOfLines={1}>{title}</Text>
        <Text style={st.body} numberOfLines={2}>{body}</Text>
        {action && <View style={st.action}><Text style={st.actionText}>{action}</Text></View>}
      </Animated.View>
    </View>
  );
}

const st = StyleSheet.create({
  phone: {
    alignSelf: 'stretch', borderRadius: 22, overflow: 'hidden', backgroundColor: '#1A1712',
    borderWidth: 1, borderColor: 'rgba(255,255,255,0.08)', paddingHorizontal: 12, alignItems: 'center',
  },
  notch: { width: 70, height: 16, borderRadius: 10, backgroundColor: '#000', marginTop: 8 },
  clock: { fontFamily: 'BricolageGrotesque_800ExtraBold', fontSize: 34, color: 'rgba(245,242,233,0.9)', marginTop: 4, letterSpacing: -1 },
  banner: {
    position: 'absolute', left: 10, right: 10, top: 40, borderRadius: 16, padding: 10,
    backgroundColor: 'rgba(58,54,48,0.96)',
  },
  bannerHead: { flexDirection: 'row', alignItems: 'center', gap: 6, marginBottom: 3 },
  icon: { width: 16, height: 16, borderRadius: 4 },
  app: { flex: 1, fontFamily: 'Inter_700Bold', fontSize: 10, letterSpacing: 1, color: 'rgba(255,255,255,0.6)' },
  now: { fontFamily: 'Inter_500Medium', fontSize: 10, color: 'rgba(255,255,255,0.5)' },
  title: { fontFamily: 'Inter_800ExtraBold', fontSize: 13.5, color: '#FFFFFF' },
  body: { fontFamily: 'Inter_500Medium', fontSize: 12.5, lineHeight: 16, color: 'rgba(255,255,255,0.82)', marginTop: 1 },
  action: { marginTop: 8, borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: 'rgba(255,255,255,0.18)', paddingTop: 7, alignItems: 'center' },
  actionText: { fontFamily: 'Inter_700Bold', fontSize: 12.5, color: '#E9B949' },
});
