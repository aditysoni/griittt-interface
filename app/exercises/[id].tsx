import React, { useEffect, useMemo, useState } from 'react';
import { ScrollView, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { SafeAreaView, useSafeAreaInsets } from 'react-native-safe-area-context';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { Image } from 'expo-image';
import { Ionicons } from '@expo/vector-icons';
import { DarkBackground } from '../../components/DarkBackground';
import { useTheme, AppTheme } from '../../components/ThemeContext';
import {
  Exercise, equipmentLabel, getExercise, imageUrl, levelLabel, muscleLabel, similarExercises,
} from '../../lib/exercises';

/** How long each position (start, end) shows in the movement preview. */
const FRAME_MS = 1000;
/** Steps shown before "Show all": enough to do the move, short enough to read mid-set. */
const KEY_STEPS = 3;

export default function ExerciseDetail() {
  const router = useRouter();
  const { id } = useLocalSearchParams<{ id: string }>();
  const { theme } = useTheme();
  const insets = useSafeAreaInsets();
  const st = useMemo(() => makeStyles(theme), [theme]);
  const e = id ? getExercise(id) : undefined;
  const [allSteps, setAllSteps] = useState(false);
  const similar = useMemo(() => (e ? similarExercises(e) : []), [e]);
  const steps = e ? (allSteps ? e.steps : e.steps.slice(0, KEY_STEPS)) : [];

  return (
    <DarkBackground>
      <SafeAreaView style={{ flex: 1 }} edges={['top']}>
        <View style={[st.topBar, { borderBottomColor: theme.border }]}>
          <TouchableOpacity onPress={() => router.back()} hitSlop={10} accessibilityLabel="Back">
            <Ionicons name="chevron-back" size={24} color={theme.text} />
          </TouchableOpacity>
          <Text style={st.topTitle}>EXERCISE</Text>
          <View style={{ width: 24 }} />
        </View>

        {!e ? (
          <View style={st.missing}>
            <Text style={st.sectionText}>This exercise isn't in the library.</Text>
          </View>
        ) : (
          <ScrollView key={e.id} contentContainerStyle={st.body}>
            {e.images.length > 0 && <MovementPreview images={e.images} st={st} theme={theme} />}

            <Text style={st.title}>{e.name}</Text>
            <View style={st.tags}>
              <Tag st={st} label={levelLabel(e.level)} />
              <Tag st={st} label={equipmentLabel(e.equipment)} />
              <Tag st={st} label={e.category[0].toUpperCase() + e.category.slice(1)} />
            </View>

            <Text style={st.section}>MUSCLES</Text>
            <View style={st.tags}>
              {e.primary.map(m => (
                <View key={m} style={[st.muscle, { backgroundColor: theme.accentSoft }]}>
                  <Text style={[st.muscleText, { color: theme.text }]}>{muscleLabel(m)}</Text>
                </View>
              ))}
              {e.secondary.map(m => (
                <View key={m} style={[st.muscle, { borderColor: theme.border, borderWidth: 1 }]}>
                  <Text style={[st.muscleText, { color: theme.textSecondary }]}>{muscleLabel(m)}</Text>
                </View>
              ))}
            </View>
            {e.secondary.length > 0 && (
              <Text style={st.legend}>Filled: main muscles · Outlined: also worked</Text>
            )}

            {e.steps.length > 0 && (
              <>
                <Text style={st.section}>HOW TO DO IT</Text>
                {steps.map((s, i) => (
                  <View key={i} style={st.step}>
                    <Text style={st.stepNum}>{i + 1}</Text>
                    <Text style={st.sectionText}>{s}</Text>
                  </View>
                ))}
                {e.steps.length > KEY_STEPS && (
                  <TouchableOpacity onPress={() => setAllSteps(v => !v)} style={st.moreBtn} hitSlop={8}>
                    <Text style={st.moreText}>
                      {allSteps ? 'Show less' : `Show all ${e.steps.length} steps`}
                    </Text>
                    <Ionicons name={allSteps ? 'chevron-up' : 'chevron-down'} size={14} color={theme.text} />
                  </TouchableOpacity>
                )}
              </>
            )}

            {similar.length > 0 && (
              <>
                <Text style={st.section}>SIMILAR EXERCISES</Text>
                <Text style={st.legend}>Same muscle, different equipment: handy when a machine is taken.</Text>
                {similar.map(x => (
                  <SimilarRow key={x.id} x={x} st={st} theme={theme} onPress={() => router.push(`/exercises/${x.id}`)} />
                ))}
              </>
            )}

            <Text style={st.credit}>Exercise photos and text: free-exercise-db (public domain)</Text>
          </ScrollView>
        )}
        {e && (
          <View style={[st.footer, { paddingBottom: Math.max(insets.bottom, 12) }]}>
            <TouchableOpacity
              style={st.logBtn}
              onPress={() => router.push({ pathname: '/workout', params: { exercise: e.id } })}
              activeOpacity={0.85}
            >
              <Ionicons name="add" size={20} color={theme.bg} />
              <Text style={st.logText}>Log this exercise</Text>
            </TouchableOpacity>
          </View>
        )}
      </SafeAreaView>
    </DarkBackground>
  );
}

/**
 * Alternates the start and end photos to suggest the movement. Both images stay
 * mounted (only opacity flips) so there's no reload flicker between frames.
 * Tap to pause on the current position.
 */
function MovementPreview({ images, st, theme }: { images: string[]; st: Styles; theme: AppTheme }) {
  const [frame, setFrame] = useState(0);
  const [playing, setPlaying] = useState(true);
  const frames = images.slice(0, 2);

  useEffect(() => {
    if (!playing || frames.length < 2) return;
    const t = setInterval(() => setFrame(f => (f + 1) % frames.length), FRAME_MS);
    return () => clearInterval(t);
  }, [playing, frames.length]);

  return (
    <TouchableOpacity
      activeOpacity={0.9}
      onPress={() => setPlaying(p => !p)}
      style={st.hero}
      accessibilityLabel={playing ? 'Pause movement preview' : 'Play movement preview'}
    >
      {frames.map((p, i) => (
        <Image
          key={p}
          source={imageUrl(p)}
          style={[StyleSheet.absoluteFill, { opacity: i === frame ? 1 : 0 }]}
          contentFit="cover"
          transition={0}
        />
      ))}
      {frames.length > 1 && (
        <View style={st.heroBar}>
          <View style={st.dots}>
            {frames.map((_, i) => (
              <View key={i} style={[st.dot, { backgroundColor: i === frame ? '#FFFFFF' : 'rgba(255,255,255,0.4)' }]} />
            ))}
            <Text style={st.heroLabel}>{frame === 0 ? 'START' : 'END'}</Text>
          </View>
          <Ionicons name={playing ? 'pause' : 'play'} size={14} color="#FFFFFF" />
        </View>
      )}
    </TouchableOpacity>
  );
}

function SimilarRow({ x, st, theme, onPress }: { x: Exercise; st: Styles; theme: AppTheme; onPress: () => void }) {
  return (
    <TouchableOpacity style={st.simRow} onPress={onPress} activeOpacity={0.7}>
      <View style={st.simThumb}>
        <Image source={imageUrl(x.images[0])} style={StyleSheet.absoluteFill} contentFit="cover" transition={150} />
      </View>
      <View style={{ flex: 1 }}>
        <Text style={st.simName} numberOfLines={1}>{x.name}</Text>
        <Text style={st.simMeta} numberOfLines={1}>{equipmentLabel(x.equipment)} · {levelLabel(x.level)}</Text>
      </View>
      <Ionicons name="chevron-forward" size={16} color={theme.textTertiary} />
    </TouchableOpacity>
  );
}

function Tag({ st, label }: { st: Styles; label: string }) {
  return <View style={st.tag}><Text style={st.tagText}>{label}</Text></View>;
}

type Styles = ReturnType<typeof makeStyles>;

const makeStyles = (t: AppTheme) => StyleSheet.create({
  topBar: { flexDirection: 'row', alignItems: 'center', paddingHorizontal: 16, paddingBottom: 12, borderBottomWidth: 1 },
  topTitle: { flex: 1, textAlign: 'center', fontSize: 14, letterSpacing: 2, color: t.text, fontFamily: 'Inter_900Black' },
  missing: { flex: 1, alignItems: 'center', justifyContent: 'center' },
  body: { padding: 16, paddingBottom: 48 },

  // The dataset's photos are 850×567 (3:2).
  hero: { width: '100%', aspectRatio: 3 / 2, borderRadius: 18, overflow: 'hidden', backgroundColor: t.card },
  heroBar: {
    position: 'absolute', left: 10, right: 10, bottom: 10, flexDirection: 'row',
    alignItems: 'center', justifyContent: 'space-between',
    backgroundColor: 'rgba(0,0,0,0.45)', borderRadius: 12, paddingHorizontal: 10, paddingVertical: 6,
  },
  dots: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  dot: { width: 6, height: 6, borderRadius: 3 },
  heroLabel: { color: '#FFFFFF', fontSize: 10, letterSpacing: 1.5, fontFamily: 'Inter_700Bold', marginLeft: 2 },

  title: { fontSize: 26, lineHeight: 32, color: t.text, fontFamily: 'BricolageGrotesque_800ExtraBold', marginTop: 18 },
  tags: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginTop: 10 },
  tag: { paddingHorizontal: 10, paddingVertical: 5, borderRadius: 8, backgroundColor: t.overlayMid },
  tagText: { fontSize: 12, color: t.textSecondary, fontFamily: 'Inter_600SemiBold' },

  section: { fontSize: 11, letterSpacing: 2, color: t.textTertiary, fontFamily: 'Inter_700Bold', marginTop: 26 },
  muscle: { paddingHorizontal: 12, paddingVertical: 7, borderRadius: 16 },
  muscleText: { fontSize: 13, fontFamily: 'Inter_700Bold' },
  legend: { fontSize: 11, color: t.textTertiary, fontFamily: 'Inter_500Medium', marginTop: 8 },

  step: { flexDirection: 'row', gap: 12, marginTop: 12 },
  stepNum: { width: 22, fontSize: 15, color: t.text, fontFamily: 'SpaceGrotesk_700Bold' },
  sectionText: { flex: 1, fontSize: 15, lineHeight: 22, color: t.textSecondary, fontFamily: 'Inter_500Medium' },

  moreBtn: { flexDirection: 'row', alignItems: 'center', gap: 4, marginTop: 14, marginLeft: 34 },
  moreText: { fontSize: 13, color: t.text, fontFamily: 'Inter_700Bold', textDecorationLine: 'underline' },

  simRow: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 8 },
  simThumb: { width: 48, height: 48, borderRadius: 10, overflow: 'hidden', backgroundColor: t.card },
  simName: { fontSize: 14, color: t.text, fontFamily: 'Inter_700Bold' },
  simMeta: { fontSize: 12, color: t.textSecondary, fontFamily: 'Inter_500Medium', marginTop: 2 },

  footer: { paddingHorizontal: 16, paddingTop: 10, borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: t.border, backgroundColor: t.bg },
  logBtn: { flexDirection: 'row', gap: 6, height: 54, borderRadius: 16, backgroundColor: t.text, alignItems: 'center', justifyContent: 'center' },
  logText: { fontSize: 16, color: t.bg, fontFamily: 'Inter_800ExtraBold' },

  credit: { fontSize: 11, color: t.textTertiary, fontFamily: 'Inter_400Regular', marginTop: 32, textAlign: 'center' },
});
