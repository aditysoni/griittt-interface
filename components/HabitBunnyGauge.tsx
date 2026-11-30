// Habits tab header: the score arc with the bunny's face inside (Rive, its mood follows the score), the score below the
// face, then the painted sprout picture and a status line.
// Rive views draw over anything they overlap, so the score text sits below the face's box, never under it.

import React, { useEffect } from 'react';
import { Image, StyleSheet, Text, View, useWindowDimensions } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import Rive, { AutoBind, Fit, useRive, useRiveNumber } from 'rive-react-native';
import type { AppTheme } from './ThemeContext';
import { GaugeArc, gaugeArcBox } from './ScoreGauge';

// Artboard "BunnyMood" (Rive file grittt-bunny-mood). View model BunnyMood.score (0-100):
// <20 sad, 20-40 neutral, 40-60 a little happy, 60-80 happy, 80+ excited. Blinks and sways its ears all the time.
const MOOD_RIV = require('../assets/garden/grittt-bunny-mood-v1.riv');
const SPROUT = require('../assets/garden/plants/sprout_scene.png'); // 1300 x 252, from the design mockup
const SPROUT_ASPECT = 252 / 1300;

const SCALE = 1.3;
const FACE_W = 112, FACE_H = FACE_W * (250 / 220);

function status(score: number | null) {
  if (score == null) return { label: 'NO SCORE YET', icon: 'leaf-outline' as const, fg: '#7B7466', bg: '#E8E2D4', line: 'Complete a habit to wake your sprout up.' };
  if (score < 20) return { label: 'NEEDS WATER', icon: 'water-outline' as const, fg: '#C0392B', bg: '#F8DDD6', line: 'Tick off a habit to perk your sprout up.' };
  if (score < 40) return { label: 'SPROUTING', icon: 'leaf-outline' as const, fg: '#B7791F', bg: '#FBE9C8', line: 'A few more habits and it will start to grow.' };
  if (score < 60) return { label: 'GETTING THERE', icon: 'trending-up' as const, fg: '#B7791F', bg: '#FBE9C8', line: 'Keep going, your sprout is finding its feet.' };
  if (score < 80) return { label: 'GROWING WELL!', icon: 'trending-up' as const, fg: '#2E7D32', bg: '#DDF0C8', line: 'Keep your build habits going and stay in control.' };
  return { label: 'THRIVING!', icon: 'sparkles' as const, fg: '#2E7D32', bg: '#DDF0C8', line: 'What a day. Your garden is loving it.' };
}

const scoreColor = (score: number | null, theme: AppTheme) =>
  score == null ? theme.textSecondary : score <= 33 ? theme.danger : score <= 66 ? theme.warning : '#2E8B3A';

export function HabitBunnyGauge({ score, theme }: { score: number | null; theme: AppTheme }) {
  const { width: screenW } = useWindowDimensions();
  const box = gaugeArcBox(SCALE);
  const [setRef, ref] = useRive();
  const [, setMood] = useRiveNumber(ref, 'score');
  useEffect(() => { if (ref) setMood(score == null ? 50 : Math.max(0, Math.min(100, score))); }, [ref, score, setMood]);
  const st = status(score);
  const faceTop = box.cy - box.r + 18;
  const textTop = faceTop + FACE_H + 4;
  const sproutW = Math.min(screenW - 24, 420);

  return (
    <View style={{ alignItems: 'center' }}>
      <View style={{ width: box.width, height: textTop + 52 }}
            accessible accessibilityLabel={score == null ? 'Habit score: no score yet' : `Habit score ${Math.round(score)} out of 100. ${st.label.toLowerCase()}`}>
        <GaugeArc score={score} theme={theme} scale={SCALE} />
        <View style={{ position: 'absolute', left: (box.width - FACE_W) / 2, top: faceTop, width: FACE_W, height: FACE_H }} pointerEvents="none">
          <Rive ref={setRef} source={MOOD_RIV} artboardName="BunnyMood" stateMachineName="State Machine 1"
                dataBinding={AutoBind(true)} fit={Fit.Contain} autoplay style={{ width: '100%', height: '100%' }} />
        </View>
        <View style={[s.scoreWrap, { top: textTop }]} pointerEvents="none">
          <Text style={[s.score, { color: scoreColor(score, theme) }]}>{score == null ? '—' : Math.round(score)} / 100</Text>
          <Text style={[s.cap, { color: theme.textSecondary }]}>HABIT SCORE</Text>
        </View>
      </View>

      <Image source={SPROUT} style={{ width: sproutW, height: sproutW * SPROUT_ASPECT, marginTop: -6 }} resizeMode="contain"
             accessibilityIgnoresInvertColors accessible={false} />

      <View style={[s.pill, { backgroundColor: st.bg }]}>
        <Ionicons name={st.icon} size={15} color={st.fg} />
        <Text style={[s.pillText, { color: st.fg }]}>{st.label}</Text>
      </View>
      <Text style={[s.line, { color: theme.textSecondary }]}>{st.line}</Text>
    </View>
  );
}

const s = StyleSheet.create({
  scoreWrap: { position: 'absolute', left: 0, right: 0, alignItems: 'center' },
  score:     { fontSize: 30, lineHeight: 34, fontFamily: 'Inter_900Black', letterSpacing: -0.5 },
  cap:       { fontSize: 11, letterSpacing: 2.5, fontFamily: 'Inter_700Bold', marginTop: 2 },
  pill:      { flexDirection: 'row', alignItems: 'center', gap: 6, paddingHorizontal: 16, paddingVertical: 8, borderRadius: 999, marginTop: 4 },
  pillText:  { fontSize: 14, letterSpacing: 1, fontFamily: 'Inter_900Black' },
  line:      { fontSize: 14, lineHeight: 20, fontFamily: 'Inter_500Medium', marginTop: 8, textAlign: 'center', paddingHorizontal: 24 },
});
