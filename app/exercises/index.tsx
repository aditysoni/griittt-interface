import React, { useDeferredValue, useMemo, useState } from 'react';
import { FlatList, ScrollView, StyleSheet, Text, TextInput, TouchableOpacity, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useRouter } from 'expo-router';
import { Image } from 'expo-image';
import { Ionicons } from '@expo/vector-icons';
import { DarkBackground } from '../../components/DarkBackground';
import { useTheme, AppTheme } from '../../components/ThemeContext';
import {
  BODY_FILTERS, EQUIP_FILTERS, Exercise, equipmentLabel, imageUrl, muscleLabel, searchExercises,
} from '../../lib/exercises';

const ROW_H = 76;

export default function ExerciseLibrary() {
  const router = useRouter();
  const { theme } = useTheme();
  const st = useMemo(() => makeStyles(theme), [theme]);

  const [query, setQuery] = useState('');
  const [bodyKey, setBodyKey] = useState('all');
  const [equipKey, setEquipKey] = useState('any');

  // Typing stays responsive: the list re-filters a beat behind the keystrokes.
  const deferredQuery = useDeferredValue(query);
  const results = useMemo(() => {
    const body = BODY_FILTERS.find(f => f.key === bodyKey)!;
    const equip = EQUIP_FILTERS.find(f => f.key === equipKey)!;
    return searchExercises(deferredQuery, body, equip);
  }, [deferredQuery, bodyKey, equipKey]);

  const filtered = bodyKey !== 'all' || equipKey !== 'any' || query.length > 0;

  return (
    <DarkBackground>
      <SafeAreaView style={{ flex: 1 }} edges={['top']}>
        <View style={[st.topBar, { borderBottomColor: theme.border }]}>
          <TouchableOpacity onPress={() => router.back()} hitSlop={10} accessibilityLabel="Back">
            <Ionicons name="chevron-back" size={24} color={theme.text} />
          </TouchableOpacity>
          <Text style={st.topTitle}>EXERCISES</Text>
          <View style={{ width: 24 }} />
        </View>

        {/* Header never shrinks: without this the list squeezes the chip rows on iOS. */}
        <View style={st.header}>
        <View style={st.searchWrap}>
          <View style={st.search}>
            <Ionicons name="search" size={18} color={theme.textTertiary} />
            <TextInput
              value={query}
              onChangeText={setQuery}
              placeholder="Search 897 exercises"
              placeholderTextColor={theme.textTertiary}
              style={st.searchInput}
              autoCorrect={false}
              autoCapitalize="none"
              returnKeyType="search"
              clearButtonMode="never"
            />
            {filtered && <Text style={st.count}>{results.length}</Text>}
            {query.length > 0 && (
              <TouchableOpacity onPress={() => setQuery('')} hitSlop={10} accessibilityLabel="Clear search">
                <Ionicons name="close-circle" size={20} color={theme.textTertiary} />
              </TouchableOpacity>
            )}
          </View>
        </View>

        <Chips
          options={BODY_FILTERS}
          value={bodyKey}
          onChange={setBodyKey}
          theme={theme}
          st={st}
        />
        <Chips
          options={EQUIP_FILTERS}
          value={equipKey}
          onChange={setEquipKey}
          theme={theme}
          st={st}
          small
        />
        </View>

        <FlatList
          style={{ flex: 1 }}
          data={results}
          keyExtractor={e => e.id}
          renderItem={({ item }) => (
            <Row e={item} st={st} theme={theme} onPress={() => router.push(`/exercises/${item.id}`)} />
          )}
          getItemLayout={(_, i) => ({ length: ROW_H, offset: ROW_H * i, index: i })}
          initialNumToRender={12}
          windowSize={7}
          keyboardShouldPersistTaps="handled"
          keyboardDismissMode="on-drag"
          contentContainerStyle={st.list}
          ListEmptyComponent={
            <View style={st.empty}>
              <Ionicons name="barbell-outline" size={32} color={theme.textTertiary} />
              <Text style={st.emptyTitle}>No exercises match</Text>
              <Text style={st.emptyText}>Try fewer words, or clear a filter.</Text>
            </View>
          }
        />
      </SafeAreaView>
    </DarkBackground>
  );
}

function Chips({ options, value, onChange, theme, st, small }: {
  options: { key: string; label: string }[];
  value: string;
  onChange: (k: string) => void;
  theme: AppTheme;
  st: ReturnType<typeof makeStyles>;
  small?: boolean;
}) {
  return (
    <View style={small ? st.chipRowSmall : st.chipRow}>
    <ScrollView
      horizontal
      showsHorizontalScrollIndicator={false}
      contentContainerStyle={st.chips}
      keyboardShouldPersistTaps="handled"
    >
      {options.map(o => {
        const on = o.key === value;
        return (
          <TouchableOpacity
            key={o.key}
            onPress={() => onChange(o.key)}
            style={[st.chip, small && st.chipSmall, on
              ? { backgroundColor: theme.text, borderColor: theme.text }
              : { borderColor: theme.border }]}
            accessibilityState={{ selected: on }}
          >
            <Text numberOfLines={1} style={[st.chipText, small && st.chipTextSmall, { color: on ? theme.bg : theme.textSecondary }]}>
              {o.label}
            </Text>
          </TouchableOpacity>
        );
      })}
    </ScrollView>
    </View>
  );
}

const Row = React.memo(function Row({ e, st, theme, onPress }: {
  e: Exercise; st: ReturnType<typeof makeStyles>; theme: AppTheme; onPress: () => void;
}) {
  const meta = [e.primary[0] && muscleLabel(e.primary[0]), equipmentLabel(e.equipment)].filter(Boolean).join(' · ');
  return (
    <TouchableOpacity style={st.row} onPress={onPress} activeOpacity={0.7}>
      <View style={st.thumb}>
        {e.images[0] ? (
          <Image source={imageUrl(e.images[0])} style={StyleSheet.absoluteFill} contentFit="cover" transition={150} recyclingKey={e.id} />
        ) : (
          <Ionicons name="barbell-outline" size={22} color={theme.textTertiary} />
        )}
      </View>
      <View style={{ flex: 1 }}>
        <Text style={st.name} numberOfLines={2}>{e.name}</Text>
        <Text style={st.meta} numberOfLines={1}>{meta}</Text>
      </View>
      <Ionicons name="chevron-forward" size={18} color={theme.textTertiary} />
    </TouchableOpacity>
  );
});

const makeStyles = (t: AppTheme) => StyleSheet.create({
  topBar: { flexDirection: 'row', alignItems: 'center', paddingHorizontal: 16, paddingBottom: 12, borderBottomWidth: 1 },
  topTitle: { flex: 1, textAlign: 'center', fontSize: 14, letterSpacing: 2, color: t.text, fontFamily: 'Inter_900Black' },

  searchWrap: { paddingHorizontal: 16, paddingTop: 14 },
  search: {
    flexDirection: 'row', alignItems: 'center', gap: 10, height: 46, borderRadius: 14,
    paddingHorizontal: 14, backgroundColor: t.card, borderWidth: 1, borderColor: t.border,
  },
  searchInput: { flex: 1, fontSize: 16, color: t.text, fontFamily: 'Inter_500Medium', paddingVertical: 0 },
  count: {
    fontSize: 12, color: t.textSecondary, fontFamily: 'SpaceGrotesk_700Bold',
    backgroundColor: t.overlayMid, paddingHorizontal: 8, paddingVertical: 2, borderRadius: 10, overflow: 'hidden',
  },

  header: { flexShrink: 0, paddingBottom: 6, borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: t.border },
  // Fixed-height rows: chips can't be stretched or squashed by the list below.
  chipRow: { height: 46, marginTop: 6 },
  chipRowSmall: { height: 38 },
  chips: { paddingHorizontal: 16, gap: 8, alignItems: 'center' },
  chip: {
    flexShrink: 0, height: 34, paddingHorizontal: 14, borderRadius: 17, borderWidth: 1,
    alignItems: 'center', justifyContent: 'center',
  },
  chipSmall: { height: 28, paddingHorizontal: 12, borderRadius: 14 },
  chipText: { fontSize: 13, lineHeight: 16, fontFamily: 'Inter_700Bold', includeFontPadding: false },
  chipTextSmall: { fontSize: 12, lineHeight: 15, fontFamily: 'Inter_600SemiBold' },

  list: { paddingHorizontal: 16, paddingTop: 4, paddingBottom: 40 },
  row: { height: ROW_H, flexDirection: 'row', alignItems: 'center', gap: 12 },
  thumb: {
    width: 56, height: 56, borderRadius: 12, overflow: 'hidden', backgroundColor: t.card,
    alignItems: 'center', justifyContent: 'center',
  },
  name: { fontSize: 15, color: t.text, fontFamily: 'Inter_700Bold' },
  meta: { fontSize: 12, color: t.textSecondary, fontFamily: 'Inter_500Medium', marginTop: 3 },

  empty: { alignItems: 'center', paddingTop: 60, gap: 8 },
  emptyTitle: { fontSize: 16, color: t.text, fontFamily: 'Inter_700Bold' },
  emptyText: { fontSize: 13, color: t.textSecondary, fontFamily: 'Inter_500Medium' },
});
