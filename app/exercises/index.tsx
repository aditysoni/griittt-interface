import React, { useDeferredValue, useMemo, useState } from 'react';
import { FlatList, Modal, Pressable, ScrollView, StyleSheet, Text, TextInput, TouchableOpacity, View } from 'react-native';
import { SafeAreaView, useSafeAreaInsets } from 'react-native-safe-area-context';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { Image } from 'expo-image';
import { Ionicons } from '@expo/vector-icons';
import { DarkBackground } from '../../components/DarkBackground';
import { useTheme, AppTheme } from '../../components/ThemeContext';
import {
  BODY_FILTERS, EQUIP_FILTERS, LEVEL_FILTERS, Exercise, Level, allExercises, bodyFilterFor,
  equipmentLabel, imageUrl, muscleLabel, searchExercises,
} from '../../lib/exercises';

const ROW_H = 76;
type Styles = ReturnType<typeof makeStyles>;

export default function ExerciseLibrary() {
  const router = useRouter();
  const params = useLocalSearchParams<{ body?: string }>();
  const { theme } = useTheme();
  const st = useMemo(() => makeStyles(theme), [theme]);

  const [query, setQuery] = useState('');
  // The Strength tab can open the library on a body part (?body=biceps).
  const [bodyKey, setBodyKey] = useState(() => bodyFilterFor(params.body));
  const [equipKey, setEquipKey] = useState('any');
  const [level, setLevel] = useState<Level>('any');
  const [showAll, setShowAll] = useState(false);
  const [sheetOpen, setSheetOpen] = useState(false);

  // Typing stays responsive: the list re-filters a beat behind the keystrokes.
  const deferredQuery = useDeferredValue(query);
  const searching = deferredQuery.trim().length > 0;

  const { results, popularView, allCount } = useMemo(() => {
    const opts = {
      query: deferredQuery,
      body: BODY_FILTERS.find(f => f.key === bodyKey)!,
      equip: EQUIP_FILTERS.find(f => f.key === equipKey)!,
      level,
    };
    const all = searchExercises({ ...opts, popularOnly: false });
    if (showAll || deferredQuery.trim()) return { results: all, popularView: false, allCount: all.length };
    const popular = searchExercises({ ...opts, popularOnly: true });
    // Nothing popular here (e.g. Stretch, or a rare equipment filter): just show everything.
    if (!popular.length) return { results: all, popularView: false, allCount: all.length };
    return { results: popular, popularView: true, allCount: all.length };
  }, [deferredQuery, bodyKey, equipKey, level, showAll]);

  const extraFilters = (equipKey !== 'any' ? 1 : 0) + (level !== 'any' ? 1 : 0);
  const bodyLabel = bodyKey === 'all' ? '' : BODY_FILTERS.find(f => f.key === bodyKey)!.label.toUpperCase();

  const listHeader = (
    <View style={st.listHead}>
      <Text style={st.listHeadText}>
        {searching ? `${results.length} RESULT${results.length === 1 ? '' : 'S'}`
          : popularView ? `POPULAR${bodyLabel ? ` · ${bodyLabel}` : ''}`
          : `ALL${bodyLabel ? ` ${bodyLabel}` : ''} · ${results.length}`}
      </Text>
      {!searching && popularView && (
        <TouchableOpacity onPress={() => setShowAll(true)} hitSlop={8}>
          <Text style={st.link}>See all {allCount}</Text>
        </TouchableOpacity>
      )}
      {!searching && !popularView && showAll && (
        <TouchableOpacity onPress={() => setShowAll(false)} hitSlop={8}>
          <Text style={st.link}>Popular only</Text>
        </TouchableOpacity>
      )}
    </View>
  );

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

        {/* Header never shrinks: without this the list squeezes the chip row on iOS. */}
        <View style={st.header}>
          <View style={st.searchWrap}>
            <View style={st.search}>
              <Ionicons name="search" size={18} color={theme.textTertiary} />
              <TextInput
                value={query}
                onChangeText={setQuery}
                placeholder={`Search ${allExercises().length} exercises`}
                placeholderTextColor={theme.textTertiary}
                style={st.searchInput}
                autoCorrect={false}
                autoCapitalize="none"
                returnKeyType="search"
                clearButtonMode="never"
              />
              {query.length > 0 && (
                <TouchableOpacity onPress={() => setQuery('')} hitSlop={10} accessibilityLabel="Clear search">
                  <Ionicons name="close-circle" size={20} color={theme.textTertiary} />
                </TouchableOpacity>
              )}
            </View>
          </View>

          {/* One row: Filters (equipment + level live in the sheet), then body parts. */}
          <View style={st.chipRow}>
            <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={st.chips} keyboardShouldPersistTaps="handled">
              <TouchableOpacity
                onPress={() => setSheetOpen(true)}
                style={[st.chip, st.filterChip, extraFilters
                  ? { backgroundColor: theme.text, borderColor: theme.text }
                  : { borderColor: theme.borderStrong }]}
                accessibilityLabel={`Filters${extraFilters ? `, ${extraFilters} on` : ''}`}
              >
                <Ionicons name="options-outline" size={15} color={extraFilters ? theme.bg : theme.text} />
                <Text numberOfLines={1} style={[st.chipText, { color: extraFilters ? theme.bg : theme.text }]}>
                  {extraFilters ? `Filters · ${extraFilters}` : 'Filters'}
                </Text>
              </TouchableOpacity>
              {BODY_FILTERS.map(o => (
                <Chip key={o.key} label={o.label} on={o.key === bodyKey} onPress={() => setBodyKey(o.key)} st={st} theme={theme} />
              ))}
            </ScrollView>
          </View>
        </View>

        <FlatList
          style={{ flex: 1 }}
          data={results}
          keyExtractor={e => e.id}
          renderItem={({ item }) => (
            <Row e={item} st={st} theme={theme} onPress={() => router.push(`/exercises/${item.id}`)} />
          )}
          ListHeaderComponent={results.length ? listHeader : undefined}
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
              {(extraFilters > 0 || bodyKey !== 'all') && (
                <TouchableOpacity
                  style={st.emptyBtn}
                  onPress={() => { setBodyKey('all'); setEquipKey('any'); setLevel('any'); }}
                >
                  <Text style={st.emptyBtnText}>Clear filters</Text>
                </TouchableOpacity>
              )}
            </View>
          }
        />

        <FilterSheet
          open={sheetOpen}
          onClose={() => setSheetOpen(false)}
          equipKey={equipKey} setEquipKey={setEquipKey}
          level={level} setLevel={setLevel}
          count={popularView ? allCount : results.length}
          st={st} theme={theme}
        />
      </SafeAreaView>
    </DarkBackground>
  );
}

function Chip({ label, on, onPress, st, theme }: {
  label: string; on: boolean; onPress: () => void; st: Styles; theme: AppTheme;
}) {
  return (
    <TouchableOpacity
      onPress={onPress}
      style={[st.chip, on ? { backgroundColor: theme.text, borderColor: theme.text } : { borderColor: theme.border }]}
      accessibilityState={{ selected: on }}
    >
      <Text numberOfLines={1} style={[st.chipText, { color: on ? theme.bg : theme.textSecondary }]}>{label}</Text>
    </TouchableOpacity>
  );
}

/** Equipment and level. Changes apply live; the button just closes the sheet. */
function FilterSheet({ open, onClose, equipKey, setEquipKey, level, setLevel, count, st, theme }: {
  open: boolean; onClose: () => void;
  equipKey: string; setEquipKey: (k: string) => void;
  level: Level; setLevel: (l: Level) => void;
  count: number; st: Styles; theme: AppTheme;
}) {
  const insets = useSafeAreaInsets();
  const changed = equipKey !== 'any' || level !== 'any';
  return (
    <Modal visible={open} transparent animationType="slide" onRequestClose={onClose}>
      <Pressable style={st.backdrop} onPress={onClose} accessibilityLabel="Close filters" />
      <View style={[st.sheet, { paddingBottom: Math.max(insets.bottom, 16) + 8 }]}>
        <View style={st.grabber} />
        <View style={st.sheetHead}>
          <Text style={st.sheetTitle}>Filters</Text>
          {changed && (
            <TouchableOpacity onPress={() => { setEquipKey('any'); setLevel('any'); }} hitSlop={8}>
              <Text style={st.link}>Reset</Text>
            </TouchableOpacity>
          )}
        </View>

        <Text style={st.sheetLabel}>EQUIPMENT</Text>
        <View style={st.wrap}>
          {EQUIP_FILTERS.map(o => (
            <Chip key={o.key} label={o.key === 'any' ? 'Any' : o.label} on={o.key === equipKey} onPress={() => setEquipKey(o.key)} st={st} theme={theme} />
          ))}
        </View>

        <Text style={st.sheetLabel}>LEVEL</Text>
        <View style={st.wrap}>
          {LEVEL_FILTERS.map(o => (
            <Chip key={o.key} label={o.key === 'any' ? 'Any' : o.label} on={o.key === level} onPress={() => setLevel(o.key)} st={st} theme={theme} />
          ))}
        </View>

        <TouchableOpacity style={st.sheetBtn} onPress={onClose} activeOpacity={0.85}>
          <Text style={st.sheetBtnText}>
            {count ? `Show ${count} exercise${count === 1 ? '' : 's'}` : 'No matches. Change a filter'}
          </Text>
        </TouchableOpacity>
      </View>
    </Modal>
  );
}

const Row = React.memo(function Row({ e, st, theme, onPress }: {
  e: Exercise; st: Styles; theme: AppTheme; onPress: () => void;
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

  header: { flexShrink: 0, paddingBottom: 4, borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: t.border },
  searchWrap: { paddingHorizontal: 16, paddingTop: 14 },
  search: {
    flexDirection: 'row', alignItems: 'center', gap: 10, height: 46, borderRadius: 14,
    paddingHorizontal: 14, backgroundColor: t.card, borderWidth: 1, borderColor: t.border,
  },
  searchInput: { flex: 1, fontSize: 16, color: t.text, fontFamily: 'Inter_500Medium', paddingVertical: 0 },

  // Fixed height: the row can't be stretched or squashed by the list below.
  chipRow: { height: 50, marginTop: 4 },
  chips: { paddingHorizontal: 16, gap: 8, alignItems: 'center' },
  chip: {
    flexShrink: 0, height: 34, paddingHorizontal: 14, borderRadius: 17, borderWidth: 1,
    flexDirection: 'row', alignItems: 'center', justifyContent: 'center',
  },
  filterChip: { gap: 6, paddingHorizontal: 12 },
  chipText: { fontSize: 13, lineHeight: 16, fontFamily: 'Inter_700Bold', includeFontPadding: false },

  list: { paddingHorizontal: 16, paddingBottom: 40 },
  listHead: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingTop: 14, paddingBottom: 2 },
  listHeadText: { fontSize: 11, letterSpacing: 1.5, color: t.textTertiary, fontFamily: 'Inter_700Bold' },
  link: { fontSize: 13, color: t.text, fontFamily: 'Inter_700Bold', textDecorationLine: 'underline' },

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
  emptyBtn: {
    marginTop: 8, paddingHorizontal: 16, height: 38, borderRadius: 19, borderWidth: 1,
    borderColor: t.borderStrong, justifyContent: 'center',
  },
  emptyBtnText: { fontSize: 13, color: t.text, fontFamily: 'Inter_700Bold' },

  backdrop: { flex: 1, backgroundColor: t.backdrop },
  sheet: {
    backgroundColor: t.cardElevated, borderTopLeftRadius: 24, borderTopRightRadius: 24,
    paddingHorizontal: 20, paddingTop: 10,
  },
  grabber: { alignSelf: 'center', width: 40, height: 4, borderRadius: 2, backgroundColor: t.borderStrong, marginBottom: 10 },
  sheetHead: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginBottom: 4 },
  sheetTitle: { fontSize: 20, color: t.text, fontFamily: 'BricolageGrotesque_800ExtraBold' },
  sheetLabel: { fontSize: 11, letterSpacing: 2, color: t.textTertiary, fontFamily: 'Inter_700Bold', marginTop: 18, marginBottom: 10 },
  wrap: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  sheetBtn: { marginTop: 26, height: 52, borderRadius: 16, backgroundColor: t.text, alignItems: 'center', justifyContent: 'center' },
  sheetBtnText: { fontSize: 15, color: t.bg, fontFamily: 'Inter_800ExtraBold' },
});
