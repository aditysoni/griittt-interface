// Bunny page. Opens with a short loader where the bunny waves above the
// carrot count, then shows the page content.
// The content below the loader is a placeholder until the real page is designed.

import React, { useState } from 'react';
import { StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useRouter } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { useTheme } from '../components/ThemeContext';
import { DarkBackground } from '../components/DarkBackground';
import { BunnyMascot } from '../components/BunnyMascot';
import { BunnyLoader } from '../components/BunnyLoader';
import { CarrotIcon } from '../components/CarrotIcon';
import { CARROT_BALANCE, carrotLabel } from '../lib/carrots';

export default function BunnyScreen() {
  const { theme } = useTheme();
  const router = useRouter();
  const [loading, setLoading] = useState(true);

  return (
    <DarkBackground>
      <SafeAreaView style={{ flex: 1 }} edges={['top', 'bottom']}>
        <View style={s.head}>
          <TouchableOpacity
            accessibilityRole="button"
            accessibilityLabel="Go back"
            onPress={() => router.back()}
            style={s.back}
          >
            <Ionicons name="arrow-back" size={22} color={theme.text} />
          </TouchableOpacity>
          <Text style={[s.title, { color: theme.text }]} accessibilityRole="header">Bunny</Text>
        </View>

        <View style={s.body}>
          <BunnyMascot height={340} />
          <View style={[s.pill, { backgroundColor: theme.card, borderColor: theme.border }]}>
            <CarrotIcon size={24} />
            <Text style={[s.count, { color: theme.text }]} maxFontSizeMultiplier={1.4}>
              {carrotLabel(CARROT_BALANCE)}
            </Text>
          </View>
          <Text style={[s.hint, { color: theme.textSecondary }]}>Tap the bunny to say hi</Text>
        </View>
      </SafeAreaView>

      {loading && <BunnyLoader carrots={CARROT_BALANCE} onDone={() => setLoading(false)} />}
    </DarkBackground>
  );
}

const s = StyleSheet.create({
  head:  { flexDirection: 'row', alignItems: 'center', gap: 8, paddingHorizontal: 16, paddingTop: 4 },
  back:  { minWidth: 44, minHeight: 44, justifyContent: 'center' },
  title: { fontSize: 22, fontFamily: 'BricolageGrotesque_800ExtraBold' },
  body:  { flex: 1, alignItems: 'center', justifyContent: 'center', gap: 16, paddingBottom: 40 },
  pill:  { flexDirection: 'row', alignItems: 'center', gap: 8, paddingVertical: 10, paddingHorizontal: 18, borderRadius: 999, borderWidth: 1 },
  count: { fontSize: 18, fontFamily: 'BricolageGrotesque_800ExtraBold' },
  hint:  { fontSize: 13, fontFamily: 'Inter_500Medium' },
});
