import React, { useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  Image,
  Modal,
  ScrollView,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import * as ImagePicker from 'expo-image-picker';
import * as FileSystem from 'expo-file-system';
import { Ionicons } from '@expo/vector-icons';
import { useRouter } from 'expo-router';
import { useAuth } from '../../lib/auth';
import { ai, habits } from '../../lib/api';
import { useTheme, AppTheme } from '../../components/ThemeContext';
import { DarkBackground } from '../../components/DarkBackground';
import { Spot } from '../../components/art/Spot';
import { GlyphIcon } from '../../components/art/GlyphIcon';
import { BG, GlyphName, TIERS } from '../../components/art/glyphs';

/**
 * Coach home: the chat is the main way in; below it, three one-off reports.
 * One accent (the coach's gold), the app's fonts and glyphs, so it reads as
 * part of Grittt rather than a bolted-on "AI" page.
 */

const GOLD = TIERS.gold;

type SnapResult = {
  name: string;
  calories: number;
  protein: number;
  carbs: number;
  fats: number;
  servingNote: string;
};

type DebriefResult = {
  summary: string;
  pattern: string;
  suggestion: string;
  identity: string;
};

export default function AIScreen() {
  const { token } = useAuth();
  const { theme } = useTheme();
  const router = useRouter();

  const [debriefLoading, setDebriefLoading] = useState(false);
  const [debrief, setDebrief] = useState<DebriefResult | null>(null);

  const [patternsLoading, setPatternsLoading] = useState(false);
  const [patterns, setPatterns] = useState<Array<{ insight: string; actionable: string }>>([]);

  const [snapImage, setSnapImage] = useState<string | null>(null);
  const [snapModal, setSnapModal] = useState(false);
  const [snapLoading, setSnapLoading] = useState(false);
  const [snapResult, setSnapResult] = useState<SnapResult | null>(null);

  const [debriefModal, setDebriefModal] = useState(false);
  const [patternsModal, setPatternsModal] = useState(false);

  async function runWeeklyDebrief() {
    if (!token) return;
    setDebriefLoading(true);
    setDebriefModal(true);
    try {
      const result = await habits.weeklyDebrief(token);
      setDebrief(result);
    } catch (err: any) {
      Alert.alert('Error', err.message);
      setDebriefModal(false);
    } finally {
      setDebriefLoading(false);
    }
  }

  async function runPatterns() {
    if (!token) return;
    setPatternsLoading(true);
    setPatternsModal(true);
    try {
      const result = await habits.patterns(token);
      setPatterns(result.patterns);
    } catch (err: any) {
      Alert.alert('Error', err.message);
      setPatternsModal(false);
    } finally {
      setPatternsLoading(false);
    }
  }

  async function snapFromSource(useCamera: boolean) {
    const perm = useCamera
      ? await ImagePicker.requestCameraPermissionsAsync()
      : await ImagePicker.requestMediaLibraryPermissionsAsync();
    if (!perm.granted) {
      Alert.alert('Permission needed', `Allow ${useCamera ? 'camera' : 'photo library'} access in Settings.`);
      return;
    }

    let result: ImagePicker.ImagePickerResult;
    try {
      // Camera: no allowsEditing — base64+allowsEditing together cause iOS to fail
      // Gallery: allowsEditing is fine
      result = useCamera
        ? await ImagePicker.launchCameraAsync({
            mediaTypes: ImagePicker.MediaTypeOptions.Images,
            base64: true,
            quality: 0.4,
            exif: false,
          })
        : await ImagePicker.launchImageLibraryAsync({
            mediaTypes: ImagePicker.MediaTypeOptions.Images,
            base64: true,
            quality: 0.4,
            allowsEditing: true,
            aspect: [1, 1],
            exif: false,
          });
    } catch (err: any) {
      Alert.alert('Camera Error', err.message || 'Could not open camera.');
      return;
    }

    if (result.canceled || !result.assets?.[0]?.uri) return;

    const asset = result.assets[0];
    setSnapImage(asset.uri);
    setSnapResult(null);
    setSnapLoading(true);
    setSnapModal(true);

    try {
      // Prefer base64 from the picker; fall back to reading the file directly
      let b64 = asset.base64 ?? null;

      if (!b64) {
        try {
          const fileRef = new FileSystem.File(asset.uri);
          b64 = await fileRef.base64();
        } catch {
          // FileSystem fallback also failed
        }
      }

      if (!b64) {
        Alert.alert('Photo', "Couldn't read that photo. Try another one.");
        setSnapImage(null);
        setSnapModal(false);
        return;
      }

      const tracked = await ai.snapTrack(token!, `data:image/jpeg;base64,${b64}`);
      setSnapResult(tracked);
    } catch (err: any) {
      Alert.alert('Meal estimate', err.message || "Couldn't read that photo. Try another one.");
      setSnapImage(null);
      setSnapModal(false);
    } finally {
      setSnapLoading(false);
    }
  }

  return (
    <DarkBackground>
      <SafeAreaView style={{ flex: 1 }} edges={['top']}>
        <View style={[st.topBar, { borderBottomColor: theme.border }]}>
          <TouchableOpacity onPress={() => (router.canGoBack() ? router.back() : router.replace('/(tabs)'))} hitSlop={12}
            accessibilityLabel="Back">
            <Ionicons name="chevron-back" size={24} color={theme.text} />
          </TouchableOpacity>
          <Text style={[st.topTitle, { color: theme.text }]}>COACH</Text>
          <View style={{ width: 24 }} />
        </View>

        <ScrollView contentContainerStyle={st.content} showsVerticalScrollIndicator={false}>
          {/* The chat: the main way in. */}
          <TouchableOpacity onPress={() => router.push('/coach' as any)} activeOpacity={0.9} style={st.hero}>
            <View style={st.heroTop}>
              <Spot glyph="whistle" color={GOLD} size={58} />
              <Text style={st.heroEyebrow}>YOUR COACH</Text>
            </View>
            <Text style={st.heroTitle}>Ask anything.{'\n'}Get a plan.</Text>
            <Text style={st.heroSub}>It knows your habits and your plan, so the answers are about you.</Text>
            <View style={st.heroBtn}>
              <Text style={st.heroBtnText}>Start a chat</Text>
              <Ionicons name="arrow-forward" size={16} color={BG} />
            </View>
          </TouchableOpacity>

          <Text style={[st.eyebrow, { color: theme.textSecondary }]}>QUICK REPORTS</Text>
          <View style={[st.list, { backgroundColor: theme.card, borderColor: theme.border }]}>
            <ToolRow theme={theme} glyph="calendar" title="Weekly review" sub="How your week went, and one thing to change."
              loading={debriefLoading} onPress={runWeeklyDebrief} />
            <View style={[st.divider, { backgroundColor: theme.border }]} />
            <ToolRow theme={theme} glyph="chart" title="Patterns" sub="What your last 30 days say about you."
              loading={patternsLoading} onPress={runPatterns} />
            <View style={[st.divider, { backgroundColor: theme.border }]} />
            <ToolRow theme={theme} glyph="plate" title="Snap a meal" sub="Pick a food photo, get calories and protein."
              loading={snapLoading} onPress={() => snapFromSource(false)} />
          </View>
          <Text style={[st.note, { color: theme.textTertiary }]}>Estimates, not medical advice.</Text>
        </ScrollView>

        {/* Weekly review */}
        <Sheet theme={theme} visible={debriefModal} title="Weekly review" onClose={() => { setDebriefModal(false); setDebrief(null); }}>
          {debriefLoading ? <Loading theme={theme} text="Looking at your week…" /> : debrief ? (
            <View style={{ gap: 22 }}>
              <Section theme={theme} label="THE WEEK" body={debrief.summary} />
              <Section theme={theme} label="WHAT STANDS OUT" body={debrief.pattern} />
              <Section theme={theme} label="TRY THIS" body={debrief.suggestion} highlight />
              <Section theme={theme} label="WHO YOU'RE BECOMING" body={debrief.identity} />
            </View>
          ) : null}
        </Sheet>

        {/* Patterns */}
        <Sheet theme={theme} visible={patternsModal} title="Patterns" onClose={() => { setPatternsModal(false); setPatterns([]); }}>
          {patternsLoading ? <Loading theme={theme} text="Reading your last 30 days…" /> : (
            <View style={{ gap: 12 }}>
              {patterns.map((p, i) => (
                <View key={i} style={[st.pattern, { backgroundColor: theme.card, borderColor: theme.border }]}>
                  <Text style={[st.patternNum, { color: theme.textTertiary }]}>{String(i + 1).padStart(2, '0')}</Text>
                  <View style={{ flex: 1, gap: 8 }}>
                    <Text style={[st.patternInsight, { color: theme.text }]}>{p.insight}</Text>
                    <Text style={[st.patternTry, { color: theme.textSecondary }]}>
                      <Text style={{ color: GOLD, fontFamily: 'Inter_900Black' }}>TRY  </Text>{p.actionable}
                    </Text>
                  </View>
                </View>
              ))}
            </View>
          )}
        </Sheet>

        {/* Snap a meal */}
        <Sheet theme={theme} visible={snapModal} title="Meal estimate" onClose={() => { setSnapModal(false); setSnapImage(null); setSnapResult(null); }}>
          {snapImage && <Image source={{ uri: snapImage }} style={st.snapImage} resizeMode="cover" />}
          {snapLoading ? <Loading theme={theme} text="Reading your plate…" /> : snapResult ? (
            <View style={{ gap: 14, marginTop: 16 }}>
              <View>
                <Text style={[st.snapName, { color: theme.text }]}>{snapResult.name}</Text>
                {!!snapResult.servingNote && <Text style={[st.snapServing, { color: theme.textSecondary }]}>{snapResult.servingNote}</Text>}
              </View>
              <View style={[st.macroRow, { borderColor: theme.border }]}>
                <Macro theme={theme} label="KCAL" value={snapResult.calories} big />
                <Macro theme={theme} label="PROTEIN" value={snapResult.protein} unit="g" />
                <Macro theme={theme} label="CARBS" value={snapResult.carbs} unit="g" />
                <Macro theme={theme} label="FAT" value={snapResult.fats} unit="g" />
              </View>
              <TouchableOpacity onPress={() => snapFromSource(false)} style={[st.secondaryBtn, { borderColor: theme.border }]}>
                <Text style={[st.secondaryText, { color: theme.text }]}>Try another photo</Text>
              </TouchableOpacity>
            </View>
          ) : null}
        </Sheet>
      </SafeAreaView>
    </DarkBackground>
  );
}

function ToolRow({ theme, glyph, title, sub, loading, onPress }: {
  theme: AppTheme; glyph: GlyphName; title: string; sub: string; loading: boolean; onPress: () => void;
}) {
  return (
    <TouchableOpacity style={st.row} onPress={onPress} disabled={loading} activeOpacity={0.7} accessibilityRole="button">
      <View style={st.rowIcon}><GlyphIcon name={glyph} color={GOLD} size={22} /></View>
      <View style={{ flex: 1, gap: 2 }}>
        <Text style={[st.rowTitle, { color: theme.text }]}>{title}</Text>
        <Text style={[st.rowSub, { color: theme.textSecondary }]}>{sub}</Text>
      </View>
      {loading ? <ActivityIndicator size="small" color={theme.textSecondary} />
        : <Ionicons name="chevron-forward" size={18} color={theme.textTertiary} />}
    </TouchableOpacity>
  );
}

function Sheet({ theme, visible, title, onClose, children }: {
  theme: AppTheme; visible: boolean; title: string; onClose: () => void; children: React.ReactNode;
}) {
  return (
    <Modal visible={visible} animationType="slide" presentationStyle="pageSheet" onRequestClose={onClose}>
      <View style={{ flex: 1, backgroundColor: theme.bg }}>
        <View style={[st.topBar, { borderBottomColor: theme.border }]}>
          <View style={{ width: 22 }} />
          <Text style={[st.topTitle, { color: theme.text }]}>{title.toUpperCase()}</Text>
          <TouchableOpacity onPress={onClose} hitSlop={12} accessibilityLabel="Close"><Ionicons name="close" size={22} color={theme.text} /></TouchableOpacity>
        </View>
        <ScrollView contentContainerStyle={st.sheetBody}>{children}</ScrollView>
      </View>
    </Modal>
  );
}

function Loading({ theme, text }: { theme: AppTheme; text: string }) {
  return (
    <View style={st.loading}>
      <ActivityIndicator color={theme.textSecondary} />
      <Text style={[st.loadingText, { color: theme.textSecondary }]}>{text}</Text>
    </View>
  );
}

function Section({ theme, label, body, highlight }: { theme: AppTheme; label: string; body: string; highlight?: boolean }) {
  return (
    <View style={highlight ? [st.highlight, { borderColor: GOLD + '55', backgroundColor: GOLD + '12' }] : undefined}>
      <Text style={[st.eyebrow, { color: highlight ? GOLD : theme.textSecondary, marginBottom: 6 }]}>{label}</Text>
      <Text style={[st.sectionBody, { color: theme.text }]}>{body}</Text>
    </View>
  );
}

function Macro({ theme, label, value, unit, big }: { theme: AppTheme; label: string; value: number; unit?: string; big?: boolean }) {
  return (
    <View style={st.macro}>
      <Text style={[st.macroValue, { color: big ? GOLD : theme.text }]}>
        {Math.round(value)}<Text style={[st.macroUnit, { color: theme.textSecondary }]}>{unit ?? ''}</Text>
      </Text>
      <Text style={[st.macroLabel, { color: theme.textTertiary }]}>{label}</Text>
    </View>
  );
}

const st = StyleSheet.create({
  topBar: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: 16, paddingVertical: 12, borderBottomWidth: 1 },
  topTitle: { fontFamily: 'Inter_900Black', fontSize: 13, letterSpacing: 3 },
  content: { padding: 18, paddingBottom: 40 },
  hero: { backgroundColor: '#14110D', borderRadius: 24, borderWidth: 1, borderColor: GOLD + '40', padding: 20, marginBottom: 26 },
  heroTop: { flexDirection: 'row', alignItems: 'center', gap: 12, marginBottom: 14 },
  heroEyebrow: { fontFamily: 'Inter_900Black', fontSize: 10, letterSpacing: 2.5, color: GOLD },
  heroTitle: { fontFamily: 'BricolageGrotesque_800ExtraBold', fontSize: 30, lineHeight: 34, color: '#F5F2E9', letterSpacing: -0.5 },
  heroSub: { fontFamily: 'Inter_500Medium', fontSize: 14, lineHeight: 20, color: '#F5F2E9', opacity: 0.65, marginTop: 8 },
  heroBtn: { flexDirection: 'row', alignItems: 'center', alignSelf: 'flex-start', gap: 8, backgroundColor: GOLD, borderRadius: 999, paddingHorizontal: 18, paddingVertical: 11, marginTop: 18 },
  heroBtnText: { fontFamily: 'Inter_800ExtraBold', fontSize: 14, color: BG },
  eyebrow: { fontFamily: 'Inter_900Black', fontSize: 10, letterSpacing: 2 },
  list: { borderWidth: 1, borderRadius: 20, marginTop: 10, overflow: 'hidden' },
  row: { flexDirection: 'row', alignItems: 'center', gap: 14, paddingHorizontal: 16, paddingVertical: 15 },
  rowIcon: { width: 40, height: 40, borderRadius: 20, backgroundColor: BG, alignItems: 'center', justifyContent: 'center' },
  rowTitle: { fontFamily: 'Inter_800ExtraBold', fontSize: 15 },
  rowSub: { fontFamily: 'Inter_500Medium', fontSize: 12.5, lineHeight: 17 },
  divider: { height: StyleSheet.hairlineWidth, marginLeft: 70 },
  note: { fontFamily: 'Inter_500Medium', fontSize: 11, textAlign: 'center', marginTop: 14 },
  sheetBody: { padding: 20, paddingBottom: 48 },
  loading: { alignItems: 'center', gap: 14, paddingTop: 60 },
  loadingText: { fontFamily: 'Inter_600SemiBold', fontSize: 14 },
  sectionBody: { fontFamily: 'Inter_500Medium', fontSize: 15, lineHeight: 23 },
  highlight: { borderWidth: 1, borderRadius: 16, padding: 14 },
  pattern: { flexDirection: 'row', gap: 12, borderWidth: 1, borderRadius: 16, padding: 16 },
  patternNum: { fontFamily: 'BricolageGrotesque_800ExtraBold', fontSize: 18, width: 26 },
  patternInsight: { fontFamily: 'Inter_700Bold', fontSize: 15, lineHeight: 21 },
  patternTry: { fontFamily: 'Inter_500Medium', fontSize: 13.5, lineHeight: 19 },
  snapImage: { width: '100%', aspectRatio: 1, borderRadius: 18 },
  snapName: { fontFamily: 'BricolageGrotesque_800ExtraBold', fontSize: 24, letterSpacing: -0.3 },
  snapServing: { fontFamily: 'Inter_500Medium', fontSize: 13, marginTop: 2 },
  macroRow: { flexDirection: 'row', borderTopWidth: 1, borderBottomWidth: 1, paddingVertical: 14 },
  macro: { flex: 1, alignItems: 'center', gap: 4 },
  macroValue: { fontFamily: 'BricolageGrotesque_800ExtraBold', fontSize: 22 },
  macroUnit: { fontFamily: 'Inter_600SemiBold', fontSize: 12 },
  macroLabel: { fontFamily: 'Inter_900Black', fontSize: 9, letterSpacing: 1.5 },
  secondaryBtn: { borderWidth: 1, borderRadius: 14, paddingVertical: 13, alignItems: 'center' },
  secondaryText: { fontFamily: 'Inter_700Bold', fontSize: 14 },
});
