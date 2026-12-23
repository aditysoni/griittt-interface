import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  ActivityIndicator, Alert, Animated, Modal, Platform, Pressable,
  RefreshControl, ScrollView, StyleSheet, Text, TextInput, TouchableOpacity, View,
} from 'react-native';
import type { ScrollViewInstance, TextInputInstance } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { DarkBackground } from '../../components/DarkBackground';
import { Ionicons } from '@expo/vector-icons';
import { useRouter } from 'expo-router';
import { useAuth } from '../../lib/auth';
import { fuel, ai, FoodLog, FoodItem, MealTime, MacroTargets, FuelDayScore, RecentFood, today, shiftDate } from '../../lib/api';
import { OneTapLog, UndoBar, MEAL_NAMES, mealForNow } from '../../components/fuel/OneTapLog';
import * as Haptics from 'expo-haptics';
import { LoadingScreen } from '../../components/LoadingScreen';
import { ErrorState } from '../../components/ErrorState';
import { DaySelector } from '../../components/DaySelector';
import { DateSwipe, useDateNav } from '../../components/DateSwipe';
import { useTheme } from '../../components/ThemeContext';
import { GlyphIcon } from '../../components/art/GlyphIcon';
import { EmptyArt } from '../../components/art/Spot';
import { GlyphName } from '../../components/art/glyphs';
import * as ImagePicker from 'expo-image-picker';

type TabMode = 'quick' | 'detailed';
const QUALITY_LABELS = ['Terrible','Very poor','Poor','Below avg','Average','Average+','Good','Great','Excellent','Outstanding','Perfect'];

export default function FuelScreen() {
  const { token, user } = useAuth();
  const { theme } = useTheme();
  const router = useRouter();

  const [selectedDate, setSelectedDate] = useState(today());
  const { goPrev, goNext, canPrev, canNext } = useDateNav(selectedDate, setSelectedDate);
  const [mode, setMode]                 = useState<TabMode>('quick');
  const [identity, setIdentity]         = useState<any>(null);
  const [logs, setLogs]                 = useState<FoodLog[]>([]);
  const [loading, setLoading]           = useState(true);
  const [loadError, setLoadError]       = useState(false);
  const [refreshing, setRefreshing]     = useState(false);
  const [submitting, setSubmitting]     = useState(false);
  const [history, setHistory]           = useState<Array<{ date: string; score: number | null }>>([]);

  const tabAnim = useRef(new Animated.Value(0)).current;
  const [tabContainerW, setTabContainerW] = useState(0);

  function switchMode(tab: TabMode) {
    setMode(tab);
    Animated.spring(tabAnim, {
      toValue: tab === 'quick' ? 0 : 1,
      useNativeDriver: false,
      damping: 18,
      stiffness: 220,
      mass: 0.8,
    }).start();
  }

  // Quick mode state
  const [stuckToMeal, setStuckToMeal]   = useState<boolean | null>(null);
  const [foodQuality, setFoodQuality]   = useState(7);
  const [hadJunk, setHadJunk]           = useState<boolean | null>(null);
  const [showQPicker, setShowQPicker]   = useState(false);

  // Detailed mode state (food items)
  const [foodItems, setFoodItems]       = useState<FoodItem[]>([]);
  const [itemName, setItemName]         = useState('');
  const [itemMealTime, setItemMealTime] = useState<MealTime>(() => mealForNow());
  const [itemCalories, setItemCalories] = useState('');
  const [itemProtein, setItemProtein]   = useState('');
  const [itemFat, setItemFat]           = useState('');
  const [itemCarbs, setItemCarbs]       = useState('');
  const [addingItem, setAddingItem]     = useState(false);
  const [scanning, setScanning]         = useState(false);

  // One-tap logging: foods you eat often, yesterday's meals, and an Undo bar.
  const [dayScore, setDayScore]         = useState<FuelDayScore | null>(null);
  const [recent, setRecent]             = useState<RecentFood[]>([]);
  const [yesterdayItems, setYesterdayItems] = useState<FoodItem[]>([]);
  const [oneTapBusy, setOneTapBusy]     = useState<string | null>(null);
  const [undo, setUndo]                 = useState<{ ids: string[]; text: string } | null>(null);
  const undoTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  useEffect(() => () => { if (undoTimer.current) clearTimeout(undoTimer.current); }, []);

  const isToday = selectedDate === today();

  const liveScore = React.useMemo(() => {
    return Math.round(
      (foodQuality / 10) * 50 +
      (stuckToMeal === true ? 30 : 0) +
      (hadJunk === false ? 20 : 0)
    );
  }, [stuckToMeal, foodQuality, hadJunk]);

  // One score for the day from the server: the better of the quick check-in and
  // the food logged. Before anything is logged today, preview the check-in.
  const hasDayScore = dayScore != null && (dayScore.checkinScore != null || dayScore.trackedScore != null);
  const todayScore = hasDayScore
    ? Math.round(dayScore!.score)
    : logs.length > 0
      ? Math.max(...logs.map(l => l.score ?? 0))
      : (isToday ? liveScore : 0);

  async function load(date: string) {
    if (!token) return;
    const from = shiftDate(today(), -13);
    const loadingToday = date === today();
    const results = await Promise.allSettled([
      fuel.identity(token),
      fuel.logs(token, date),
      fuel.items(token, date),
      fuel.history(token, from, date),
      fuel.day(token, date),
      loadingToday ? fuel.recent(token) : Promise.resolve([]),
      loadingToday ? fuel.items(token, shiftDate(date, -1)) : Promise.resolve([]),
    ]);
    // Items + logs are the core of this screen — if both fail it's a load error.
    if (results[1].status === 'rejected' && results[2].status === 'rejected') {
      setLoadError(true);
      return;
    }
    setLoadError(false);
    const val = <T,>(i: number, fb: T): T =>
      results[i].status === 'fulfilled' ? (results[i] as PromiseFulfilledResult<T>).value : fb;
    setIdentity(val(0, null as any));
    setLogs(val(1, [] as any));
    setFoodItems(val(2, [] as any));
    setHistory(val(3, [] as any));
    setDayScore(val(4, null as any));
    setRecent(val(5, [] as any));
    setYesterdayItems(val(6, [] as any));
  }

  function showUndo(ids: string[], text: string) {
    if (undoTimer.current) clearTimeout(undoTimer.current);
    setUndo({ ids, text });
    undoTimer.current = setTimeout(() => setUndo(null), 5000);
  }

  async function eatAgain(food: RecentFood) {
    if (!token || oneTapBusy) return;
    setOneTapBusy(food.id);
    try {
      const added = await fuel.eatAgain(token, food.id, { date: selectedDate, mealTime: itemMealTime });
      Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => {});
      showUndo([added.id], `${food.name} added to ${MEAL_NAMES[itemMealTime]}`);
      await load(selectedDate);
    } catch (err: any) { Alert.alert('Error', err.message); }
    finally { setOneTapBusy(null); }
  }

  async function copyFromYesterday(meal?: MealTime) {
    if (!token || oneTapBusy) return;
    setOneTapBusy('copy');
    try {
      const r = await fuel.copyItems(token, { fromDate: shiftDate(selectedDate, -1), toDate: selectedDate, mealTime: meal });
      Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => {});
      const n = r.items.length;
      showUndo(r.items.map(i => i.id), meal
        ? `Yesterday's ${MEAL_NAMES[meal]} added (${n} ${n === 1 ? 'food' : 'foods'})`
        : `Yesterday copied (${n} ${n === 1 ? 'food' : 'foods'})`);
      await load(selectedDate);
    } catch (err: any) { Alert.alert('Error', err.message); }
    finally { setOneTapBusy(null); }
  }

  async function undoLast() {
    if (!token || !undo) return;
    const ids = undo.ids;
    setUndo(null);
    if (undoTimer.current) clearTimeout(undoTimer.current);
    try {
      for (const id of ids) await fuel.deleteItem(token, id);
    } catch (err: any) { Alert.alert('Error', err.message); }
    await load(selectedDate);
  }

  function resetDetailedForm() {
    setItemName(''); setItemMealTime(mealForNow());
    setItemCalories(''); setItemProtein(''); setItemFat(''); setItemCarbs('');
  }

  async function handleSnapTrack(source: 'camera' | 'gallery') {
    const fn = source === 'camera' ? ImagePicker.launchCameraAsync : ImagePicker.launchImageLibraryAsync;
    let perms;
    if (source === 'camera') {
      perms = await ImagePicker.requestCameraPermissionsAsync();
    } else {
      perms = await ImagePicker.requestMediaLibraryPermissionsAsync();
    }
    if (!perms.granted) { Alert.alert('Permission needed', 'Allow access in Settings.'); return; }

    const result = await fn({ mediaTypes: 'images' as any, quality: 0.7, base64: true, allowsEditing: true, aspect: [4, 3] });
    if (result.canceled || !result.assets?.[0]?.base64) return;

    setScanning(true);
    try {
      // Send a data URI to match the AI tab's call site. The backend accepts
      // both raw base64 and a data URI, so this is purely for consistency.
      const data = await ai.snapTrack(token!, `data:image/jpeg;base64,${result.assets[0].base64!}`);
      setItemName(data.name);
      setItemCalories(data.calories ? String(Math.round(data.calories)) : '');
      setItemProtein(data.protein  ? String(Math.round(data.protein))  : '');
      setItemCarbs(data.carbs    ? String(Math.round(data.carbs))    : '');
      setItemFat(data.fats     ? String(Math.round(data.fats))     : '');
    } catch (err: any) { Alert.alert('Snap failed', err.message); }
    finally { setScanning(false); }
  }

  async function submitDetailedItem() {
    if (!token || !itemName.trim()) { Alert.alert('INCOMPLETE', 'Enter a food name.'); return; }
    setAddingItem(true);
    try {
      await fuel.addItem(token, {
        date: selectedDate,
        name: itemName.trim(),
        mealTime: itemMealTime,
        calories: itemCalories ? Number(itemCalories) : undefined,
        protein:  itemProtein  ? Number(itemProtein)  : undefined,
        fat:      itemFat      ? Number(itemFat)      : undefined,
        carbs:    itemCarbs    ? Number(itemCarbs)    : undefined,
      });
      resetDetailedForm();
      await load(selectedDate);
    } catch (err: any) { Alert.alert('Error', err.message); }
    finally { setAddingItem(false); }
  }

  async function deleteItem(id: string) {
    if (!token) return;
    try {
      const r = await fuel.deleteItem(token, id);
      setFoodItems(prev => prev.filter(i => i.id !== id));
      if (r?.day) setDayScore(r.day);
    } catch (err: any) { Alert.alert('Error', err.message); }
  }

  async function updateItem(item: FoodItem, patch: { calories?: number; protein?: number; fat?: number; carbs?: number }) {
    if (!token) return;
    try {
      // Single round-trip via PUT /fuel/items/:id (replaced the old delete-then-readd dance).
      await fuel.editItem(token, item.id, patch);
      await load(selectedDate);
    } catch (err: any) { Alert.alert('Error', err.message); }
  }

  useEffect(() => { load(selectedDate).finally(() => setLoading(false)); }, [token, selectedDate]);
  const onRefresh = useCallback(async () => { setRefreshing(true); await load(selectedDate); setRefreshing(false); }, [token, selectedDate]);

  async function submitQuick() {
    if (!token || stuckToMeal === null || hadJunk === null) { Alert.alert('INCOMPLETE', 'Answer all three questions.'); return; }
    setSubmitting(true);
    try {
      await fuel.log(token, { mode: 'simple', date: selectedDate, hadThreeMeals: stuckToMeal, foodQuality, hadJunkFood: hadJunk });
      setStuckToMeal(null); setHadJunk(null); setFoodQuality(7);
      await load(selectedDate);
    } catch (err: any) { Alert.alert('Error', err.message); }
    finally { setSubmitting(false); }
  }


  if (loading) return <LoadingScreen />;

  return (
    <DarkBackground><SafeAreaView style={s.safe} edges={['top']}>
      {/* Header */}
      <View style={s.topBar}>
        <View>
          <Text style={[s.modeLabel, { color: theme.text, fontFamily: 'Inter_900Black' }]}>FUEL MODE</Text>
          <Text style={[s.eatClean, { color: theme.text, fontFamily: 'Inter_900Black' }]}>EAT CLEAN</Text>
        </View>
        <View style={{ flex: 1 }} />
        <TouchableOpacity style={[s.topIcon, { borderColor: theme.border }]} onPress={() => router.push('/(tabs)/ai')}>
          <Ionicons name="sparkles" size={15} color="#34C759" />
        </TouchableOpacity>
        <TouchableOpacity style={[s.topIcon, { borderColor: theme.border }]} onPress={() => router.push('/(tabs)/profile')}>
          <Ionicons name="settings-outline" size={15} color={theme.text} />
        </TouchableOpacity>
      </View>
      <View style={s.datesRow}>
        <DaySelector selectedDate={selectedDate} onSelect={setSelectedDate} />
      </View>

      <DateSwipe onPrev={goPrev} onNext={goNext} canPrev={canPrev} canNext={canNext}>
      <ScrollView style={{ flex: 1 }} contentContainerStyle={s.scroll} showsVerticalScrollIndicator={false}
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} tintColor={theme.text} />}>
        <FuelScoreCard score={todayScore} history={history} selectedDate={selectedDate} theme={theme} />
        {hasDayScore && (
          <Text style={[s.scoreSource, { color: theme.textSecondary, fontFamily: 'Inter_500Medium' }]}>
            {dayScore!.checkinScore != null && dayScore!.trackedScore != null
              ? `Check-in ${dayScore!.checkinScore} · food log ${dayScore!.trackedScore} — the better one counts`
              : dayScore!.trackedScore != null
                ? 'From the food you logged: calories, protein and meals covered'
                : 'From your quick check-in. Log food too, and the better score counts'}
          </Text>
        )}

        {loadError && (
          <ErrorState
            message="Couldn't load your fuel log."
            onRetry={() => { setLoading(true); load(selectedDate).finally(() => setLoading(false)); }}
          />
        )}

        {/* QUICK / DETAILED toggle — directly under score card */}
        {!loadError && <>
        <View
          style={[s.tabToggle, { backgroundColor: theme.surface }]}
          onLayout={e => setTabContainerW(e.nativeEvent.layout.width)}
        >
          {tabContainerW > 0 && (
            <Animated.View style={[s.tabPill, {
              backgroundColor: theme.card,
              width: (tabContainerW - 8) / 2,
              transform: [{ translateX: tabAnim.interpolate({ inputRange: [0, 1], outputRange: [0, (tabContainerW - 8) / 2] }) }],
            }]} />
          )}
          <TouchableOpacity style={s.tabBtn} onPress={() => switchMode('quick')} activeOpacity={0.8}>
            <Text style={[s.tabBtnText, { color: mode === 'quick' ? theme.text : theme.textSecondary, fontFamily: 'Inter_900Black' }]}>QUICK</Text>
          </TouchableOpacity>
          <TouchableOpacity style={s.tabBtn} onPress={() => switchMode('detailed')} activeOpacity={0.8}>
            <Text style={[s.tabBtnText, { color: mode === 'detailed' ? theme.text : theme.textSecondary, fontFamily: 'Inter_900Black' }]}>DETAILED</Text>
          </TouchableOpacity>
        </View>

        {/* Macro tracker — DETAILED mode only. QUICK stays focused on diet/junk/quality questions. */}
        {mode === 'detailed' && (
          <MacroTracker
            items={foodItems}
            theme={theme}
            targets={user?.macroTargets ?? MACRO_TARGETS}
            onQuickLog={isToday ? async (macros) => {
              if (!token) return;
              try {
                await fuel.addItem(token, { date: selectedDate, name: 'Quick entry', mealTime: mealForNow(), ...macros });
                await load(selectedDate);
              } catch (err: any) { Alert.alert('Error', err.message); }
            } : undefined}
          />
        )}

        {/* QUICK */}
        {mode === 'quick' && isToday && (
          <>
            {/* Question cards */}
            <QuestionCard
              glyph="plate"
              color="#22A664"
              label="STUCK TO YOUR DIET?"
              sub="Did you follow your planned meals today?"
              state={stuckToMeal}
              onAnswer={setStuckToMeal}
              yesColor="#22A664"
              noColor="#E84A4A"
              theme={theme}
            />
            <QuestionCard
              glyph="burger"
              color="#F0A12E"
              label="HAD JUNK FOOD?"
              sub="Any processed or unhealthy food?"
              state={hadJunk}
              onAnswer={setHadJunk}
              yesColor="#E84A4A"
              noColor="#22A664"
              theme={theme}
            />

            {/* Food Quality card */}
            <View style={[qcs.card, { backgroundColor: theme.card, borderColor: theme.border }]}>
              <View style={{ flexDirection: 'row', gap: 12, alignItems: 'center' }}>
                <View style={qcs.iconBubble}>
                  <GlyphIcon name="star" color="#E9B949" size={38} />
                </View>
                <View style={{ flex: 1 }}>
                  <Text style={[qcs.label, { color: theme.text, fontFamily: 'Inter_900Black' }]}>FOOD QUALITY</Text>
                  <Text style={[qcs.sub, { color: theme.textSecondary, fontFamily: 'Inter_500Medium' }]}>
                    {QUALITY_LABELS[foodQuality]} · tap to adjust
                  </Text>
                </View>
                <Text style={{ fontSize: 22, color: '#22A664', fontFamily: 'SpaceGrotesk_700Bold' }}>
                  {foodQuality}<Text style={{ fontSize: 13, color: theme.textMuted, fontFamily: 'Inter_400Regular' }}>/10</Text>
                </Text>
              </View>
              <TouchableOpacity onPress={() => setShowQPicker(true)} activeOpacity={0.75} style={{ marginTop: 12 }}>
                <View style={{ flexDirection: 'row', gap: 4 }}>
                  {Array.from({ length: 10 }).map((_, i) => (
                    <View key={i} style={{
                      flex: 1, height: 8, borderRadius: 4,
                      backgroundColor: i < foodQuality ? '#22A664' : theme.surface,
                    }} />
                  ))}
                </View>
                <Text style={[{ fontSize: 8, letterSpacing: 1.5, marginTop: 5, opacity: 0.5 }, { color: theme.textMuted, fontFamily: 'Inter_700Bold' }]}>
                  TAP TO ADJUST
                </Text>
              </TouchableOpacity>
            </View>

            {/* Quality bottom-sheet modal */}
            <Modal visible={showQPicker} transparent animationType="slide">
              <Pressable style={[qs.backdrop, { backgroundColor: theme.backdrop }]} onPress={() => setShowQPicker(false)} />
              <View style={[qs.sheet, { backgroundColor: theme.cardElevated }]}>
                <View style={[qs.handle, { backgroundColor: theme.border }]} />
                <Text style={[qs.sheetTitle, { color: theme.text, fontFamily: 'Inter_900Black' }]}>FOOD QUALITY</Text>
                <Text style={[qs.sheetSub, { color: '#34C759', fontFamily: 'Inter_700Bold' }]}>{QUALITY_LABELS[foodQuality]}</Text>
                <QualityScroll value={foodQuality} onChange={setFoodQuality} theme={theme} />
                <TouchableOpacity style={[qs.doneBtn, { backgroundColor: theme.text }]} onPress={() => setShowQPicker(false)}>
                  <Text style={[qs.doneBtnText, { color: theme.bg, fontFamily: 'Inter_900Black' }]}>DONE</Text>
                </TouchableOpacity>
              </View>
            </Modal>

            {/* Primary action for the screen, so it takes the accent. It used to fill
                with theme.text and label itself #FFFFFF — white on cream in dark
                mode — with a cream arrow on a hardcoded lime disc. The disc now
                inverts against the lime fill instead of disappearing into it. */}
            <TouchableOpacity
              style={[s.logFuelBtn, {
                backgroundColor: theme.accent,
                opacity: (stuckToMeal === null || hadJunk === null || submitting) ? 0.4 : 1,
              }]}
              onPress={submitQuick}
              disabled={stuckToMeal === null || hadJunk === null || submitting}
              activeOpacity={0.85}
            >
              <Text style={[s.logFuelBtnText, { color: theme.accentText, fontFamily: 'Inter_900Black' }]}>
                {submitting ? 'LOGGING...' : 'LOG FUEL'}
              </Text>
              <View style={[s.logFuelArrow, { backgroundColor: theme.accentText }]}>
                <Ionicons name="arrow-forward" size={12} color={theme.accent} />
              </View>
            </TouchableOpacity>
          </>
        )}

        {/* ── DETAILED: food item entry form ── */}
        {mode === 'detailed' && isToday && (
          <View style={s.detailedWrap}>
            {/* Meal time chips */}
            <Text style={[s.detailFieldLabel, { color: theme.textSecondary, fontFamily: 'Inter_700Bold' }]}>LOGGING TO</Text>
            <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={s.mealTimeRow}>
              {(['morning','brunch','lunch','evening','dinner','snacks'] as MealTime[]).map(mt => (
                <TouchableOpacity
                  key={mt}
                  style={[s.mealChip, {
                    backgroundColor: itemMealTime === mt ? theme.text : (theme.isDark ? '#1E1E1E' : '#FFFFFF'),
                    borderColor: itemMealTime === mt ? theme.text : theme.border,
                  }]}
                  onPress={() => setItemMealTime(mt)}
                  activeOpacity={0.7}
                >
                  {/* Selected chip inverts to theme.text, so the ink flips to stay visible. */}
                  <GlyphIcon
                    name={MEAL_TIME_GLYPHS[mt] ?? 'plate'}
                    color={MEAL_ACCENT}
                    size={15}
                    inkColor={itemMealTime === mt ? theme.bg : theme.textSecondary}
                  />
                  <Text style={[s.mealChipLabel, {
                    color: itemMealTime === mt ? theme.bg : theme.textSecondary,
                    fontFamily: 'Inter_700Bold',
                  }]}>{mt.toUpperCase()}</Text>
                </TouchableOpacity>
              ))}
            </ScrollView>

            <OneTapLog
              theme={theme}
              mealTime={itemMealTime}
              recent={recent}
              todayItems={foodItems}
              yesterdayItems={yesterdayItems}
              busy={oneTapBusy}
              onEatAgain={eatAgain}
              onCopy={copyFromYesterday}
            />
            {undo && <UndoBar theme={theme} text={undo.text} onUndo={undoLast} />}

            {/* Snap row */}
            <View style={s.snapRow}>
              <TouchableOpacity
                style={[s.snapBtn, { borderColor: theme.border, backgroundColor: theme.isDark ? '#1E1E1E' : '#FFFFFF', opacity: scanning ? 0.6 : 1 }]}
                onPress={() => handleSnapTrack('camera')}
                disabled={scanning}
                activeOpacity={0.7}
              >
                {scanning
                  ? <ActivityIndicator size="small" color={theme.text} />
                  : <Ionicons name="camera" size={18} color={theme.text} />
                }
                <Text style={[s.snapBtnText, { color: theme.text, fontFamily: 'Inter_700Bold' }]}>
                  {scanning ? 'ANALYSING...' : 'SNAP & TRACK'}
                </Text>
              </TouchableOpacity>
              <TouchableOpacity
                style={[s.snapBtnSm, { borderColor: theme.border, backgroundColor: theme.isDark ? '#1E1E1E' : '#FFFFFF' }]}
                onPress={() => handleSnapTrack('gallery')}
                disabled={scanning}
                activeOpacity={0.7}
              >
                <Ionicons name="images-outline" size={18} color={theme.textSecondary} />
              </TouchableOpacity>
            </View>

            <View style={s.orRow}>
              <View style={[s.orLine, { backgroundColor: theme.border }]} />
              <Text style={[s.orText, { color: theme.textSecondary, fontFamily: 'Inter_700Bold' }]}>OR ENTER MANUALLY</Text>
              <View style={[s.orLine, { backgroundColor: theme.border }]} />
            </View>

            {/* Food name */}
            <View style={[s.foodNameBox, { borderColor: theme.border, backgroundColor: theme.isDark ? '#1E1E1E' : '#FFFFFF' }]}>
              <Ionicons name="fast-food-outline" size={16} color={theme.textSecondary} style={{ marginRight: 8 }} />
              <TextInput
                style={[s.foodNameInput, { color: theme.text, fontFamily: 'Inter_700Bold' }]}
                value={itemName}
                onChangeText={setItemName}
                placeholder="Food name..."
                placeholderTextColor={theme.textSecondary}
                autoCapitalize="words"
              />
            </View>

            <TouchableOpacity
              style={[s.submitBtn, { backgroundColor: theme.tabActiveBg, opacity: (!itemName.trim() || addingItem) ? 0.4 : 1 }]}
              onPress={submitDetailedItem}
              disabled={!itemName.trim() || addingItem}
            >
              <Text style={[s.submitBtnText, { color: theme.tabActiveText, fontFamily: 'Inter_900Black' }]}>
                {addingItem ? 'SAVING...' : 'LOG FOOD →'}
              </Text>
            </TouchableOpacity>
          </View>
        )}

        {/* ── QUICK: show food_logs entries only ── */}
        {mode === 'quick' && (
          <>
            {!isToday && logs.length === 0 && (
              <EmptyArt
                glyph="plate"
                color={theme.accent}
                title="Nothing logged this day"
                body="Past days are read-only. Today's plate is still open."
                textColor={theme.text}
                subColor={theme.textSecondary}
              />
            )}
            {logs.length > 0 && (
              <>
                <View style={s.sectionHeader}>
                  <Text style={[s.sectionTitle, { color: theme.textSecondary, fontFamily: 'Inter_700Bold' }]}>LOGGED MEALS</Text>
                  <Text style={[s.sectionCount, { color: theme.textSecondary, fontFamily: 'SpaceGrotesk_500Medium' }]}>{String(logs.length).padStart(2,'0')} ENTRIES</Text>
                </View>
                {logs.map(log => <MealRow key={log.id} log={log} theme={theme} />)}
              </>
            )}
          </>
        )}

        {/* ── DETAILED: show food items with macros ── */}
        {mode === 'detailed' && (
          <>
            {!isToday && foodItems.length === 0 && (
              <EmptyArt
                glyph="plate"
                color={theme.accent}
                title="No food logged this day"
                body="Log what you eat today and the macros add themselves up."
                textColor={theme.text}
                subColor={theme.textSecondary}
              />
            )}
            {foodItems.length > 0 && (
              <>
                <View style={s.sectionHeader}>
                  <Text style={[s.sectionTitle, { color: theme.textSecondary, fontFamily: 'Inter_700Bold' }]}>WHAT YOU ATE</Text>
                  <Text style={[s.sectionCount, { color: theme.textSecondary, fontFamily: 'SpaceGrotesk_500Medium' }]}>{String(foodItems.length).padStart(2,'0')} ITEMS</Text>
                </View>
                {foodItems.map(item => (
                  <FoodItemCard
                    key={item.id}
                    item={item}
                    theme={theme}
                    onDelete={isToday ? () => deleteItem(item.id) : undefined}
                    onUpdate={isToday ? (patch) => updateItem(item, patch) : undefined}
                  />
                ))}
                <MacroTotalsBar items={foodItems} theme={theme} />
              </>
            )}
          </>
        )}
        </>}

      </ScrollView>
      </DateSwipe>
    </SafeAreaView></DarkBackground>
  );
}

function dayLetter(dateStr: string) {
  return ['M','T','W','T','F','S','S'][(new Date(dateStr + 'T12:00:00').getDay() + 6) % 7];
}

function FuelScoreCard({ score, history, selectedDate, theme }: {
  score: number;
  history: Array<{ date: string; score: number | null }>;
  selectedDate: string;
  theme: any;
}) {
  const last7 = React.useMemo(() => {
    const days: { date: string; score: number | null }[] = [];
    for (let i = 6; i >= 0; i--) {
      const d = shiftDate(today(), -i);
      const found = history.find(h => h.date === d);
      days.push({ date: d, score: found?.score ?? null });
    }
    return days;
  }, [history]);

  const { trend, delta } = React.useMemo(() => {
    const prev = last7.slice(0, 6).filter(d => d.score != null).map(d => d.score as number);
    const avg = prev.length ? Math.round(prev.reduce((a, b) => a + b, 0) / prev.length) : null;
    const diff = avg != null ? score - avg : null;
    const scored = last7.filter(d => d.score != null).map(d => d.score as number);
    if (scored.length < 3) return { trend: { label: 'SHOWING UP', color: '#0A84FF', icon: '·' }, delta: diff };
    const half = Math.floor(scored.length / 2);
    const early  = scored.slice(0, half).reduce((a, b) => a + b, 0) / half;
    const recent = scored.slice(-half).reduce((a, b) => a + b, 0) / half;
    const d = recent - early;
    if (d > 8)  return { trend: { label: 'GETTING BETTER', color: '#34C759', icon: '↑' }, delta: diff };
    if (d < -8) return { trend: { label: 'DECLINING',      color: '#FF453A', icon: '↓' }, delta: diff };
    return { trend: { label: 'CONSISTENT', color: '#0A84FF', icon: '→' }, delta: diff };
  }, [last7, score]);

  const scoreColor = score >= 70 ? '#22A664' : score >= 50 ? '#F0A12E' : '#E84A4A';
  const isToday = selectedDate === today();

  return (
    // #1A1A1A was a cool grey card sitting on a warm carbon ground; theme.card
    // keeps it in the same family. The border stays score-coloured on purpose.
    <View style={[sc.card, { backgroundColor: theme.card, borderColor: scoreColor }]}>
      {/* Top row: score left, trend+delta right */}
      <View style={sc.top}>
        <View style={sc.left}>
          <Text style={[sc.eyebrow, { color: theme.textSecondary, fontFamily: 'Inter_700Bold' }]}>
            {isToday ? "TODAY'S FUEL" : 'FUEL SCORE'}
          </Text>
          <Text style={[sc.scoreNum, { color: scoreColor, fontFamily: 'SpaceGrotesk_700Bold' }]}>{score}</Text>
        </View>

        <View style={sc.right}>
          {trend && (
            <View style={[sc.trendPill, { backgroundColor: trend.color + '25' }]}>
              <Text style={[sc.trendText, { color: trend.color, fontFamily: 'Inter_900Black' }]}>
                {trend.icon}  {trend.label}
              </Text>
            </View>
          )}
          {delta != null && (
            <Text style={[sc.deltaText, { color: theme.textSecondary, fontFamily: 'Inter_500Medium' }]}>
              {delta > 0 ? '+' : ''}{delta} vs last 7 days
            </Text>
          )}
        </View>
      </View>

      {/* Divider */}
      <View style={[sc.divider, { backgroundColor: theme.border }]} />

      {/* 7-day coloured squares */}
      <View style={sc.gridRow}>
        {last7.map((day) => {
          const s = day.score;
          const isSelected = day.date === selectedDate;
          const bg = s == null
            ? (theme.isDark ? 'rgba(255,255,255,0.07)' : 'rgba(0,0,0,0.06)')
            : s >= 70 ? '#22A664' : s >= 50 ? '#F0A12E' : '#E84A4A';
          const textColor = s == null ? theme.textSecondary : '#FFFFFF';
          return (
            <View key={day.date} style={[sc.square, {
              backgroundColor: bg,
              borderWidth: isSelected ? 2 : 0,
              borderColor: theme.text,
              opacity: s == null ? 0.5 : 1,
            }]}>
              <Text style={[sc.squareNum, { color: textColor, fontFamily: 'SpaceGrotesk_700Bold' }]}>
                {s ?? '·'}
              </Text>
              <Text style={[sc.squareDay, { color: textColor, fontFamily: 'Inter_700Bold' }]}>
                {dayLetter(day.date)}
              </Text>
            </View>
          );
        })}
      </View>
    </View>
  );
}

const sc = StyleSheet.create({
  card:       { marginHorizontal: 16, marginBottom: 14, borderWidth: 1.5, borderRadius: 18, overflow: 'hidden' },
  top:        { flexDirection: 'row', alignItems: 'flex-start', justifyContent: 'space-between', padding: 16, paddingBottom: 14 },
  left:       { gap: 2 },
  eyebrow:    { fontSize: 10, letterSpacing: 2 },
  scoreNum:   { fontSize: 64, lineHeight: 68, letterSpacing: -2 },
  right:      { alignItems: 'flex-end', gap: 6, paddingTop: 2 },
  trendPill:  { flexDirection: 'row', alignItems: 'center', paddingHorizontal: 10, paddingVertical: 5, borderRadius: 999 },
  trendText:  { fontSize: 10, letterSpacing: 1.5 },
  deltaText:  { fontSize: 11 },
  divider:    { height: 1, marginHorizontal: 0 },
  gridRow:    { flexDirection: 'row', padding: 12, gap: 6 },
  square:     { flex: 1, borderRadius: 10, paddingVertical: 8, alignItems: 'center', gap: 3 },
  squareNum:  { fontSize: 13, lineHeight: 15 },
  squareDay:  { fontSize: 9, letterSpacing: 0.5 },
});

const ITEM_W = 56;
const SCORES = [0,1,2,3,4,5,6,7,8,9,10];

function QualityScroll({ value, onChange, theme }: { value: number; onChange: (n: number) => void; theme: any }) {
  const scrollRef = React.useRef<ScrollViewInstance>(null);

  React.useEffect(() => {
    scrollRef.current?.scrollTo({ x: value * ITEM_W, animated: true });
  }, []);

  return (
    <ScrollView
      ref={scrollRef}
      horizontal
      showsHorizontalScrollIndicator={false}
      snapToInterval={ITEM_W}
      decelerationRate="fast"
      contentContainerStyle={qs.row}
      onMomentumScrollEnd={e => {
        const idx = Math.round(e.nativeEvent.contentOffset.x / ITEM_W);
        onChange(Math.max(0, Math.min(10, idx)));
      }}
    >
      {SCORES.map(n => {
        const active = n === value;
        return (
          <TouchableOpacity
            key={n}
            style={[qs.item, { width: ITEM_W }]}
            onPress={() => { onChange(n); scrollRef.current?.scrollTo({ x: n * ITEM_W, animated: true }); }}
            activeOpacity={0.7}
          >
            <Text style={[qs.num, {
              color: active ? theme.text : theme.textMuted,
              fontSize: active ? 40 : 28,
              fontFamily: active ? 'Inter_900Black' : 'Inter_500Medium',
            }]}>
              {n}
            </Text>
            {active && <View style={[qs.dot, { backgroundColor: '#34C759' }]} />}
          </TouchableOpacity>
        );
      })}
    </ScrollView>
  );
}

const qs = StyleSheet.create({
  row:        { paddingHorizontal: 24, paddingVertical: 12, alignItems: 'center' },
  item:       { alignItems: 'center', justifyContent: 'center', height: 64, gap: 4 },
  num:        { lineHeight: 48 },
  dot:        { width: 4, height: 4, borderRadius: 2 },
  backdrop:   { flex: 1 },
  sheet:      { borderTopLeftRadius: 24, borderTopRightRadius: 24, paddingBottom: 40, paddingTop: 12 },
  handle:     { width: 40, height: 4, borderRadius: 2, alignSelf: 'center', marginBottom: 20 },
  sheetTitle: { fontSize: 14, letterSpacing: 3, textAlign: 'center' },
  sheetSub:   { fontSize: 10, letterSpacing: 2, textAlign: 'center', marginTop: 6, marginBottom: 8 },
  doneBtn:    { marginHorizontal: 24, marginTop: 20, paddingVertical: 16, alignItems: 'center', borderRadius: 12 },
  doneBtnText:{ fontSize: 11, letterSpacing: 4 },
});

const MACRO_TARGETS = { calories: 2000, protein: 150, fat: 65, carbs: 250 };
const MACRO_COLORS  = { calories: '#FF9500', protein: '#0A84FF', fat: '#FFD60A', carbs: '#34C759' };

function MacroTracker({ items, theme, targets, onQuickLog }: {
  items: FoodItem[];
  theme: any;
  targets: MacroTargets;
  onQuickLog?: (macros: { calories?: number; protein?: number; fat?: number; carbs?: number }) => void;
}) {
  const totals = items.reduce(
    (a, i) => ({
      calories: a.calories + (i.calories ?? 0),
      protein:  a.protein  + (i.protein  ?? 0),
      fat:      a.fat      + (i.fat      ?? 0),
      carbs:    a.carbs    + (i.carbs    ?? 0),
    }),
    { calories: 0, protein: 0, fat: 0, carbs: 0 }
  );

  const [inputCal,  setInputCal]  = React.useState('');
  const [inputPro,  setInputPro]  = React.useState('');
  const [inputCarb, setInputCarb] = React.useState('');
  const [inputFat,  setInputFat]  = React.useState('');
  const [focused, setFocused] = React.useState<string | null>(null);
  const [saving, setSaving]   = React.useState(false);

  const calRef  = React.useRef<TextInputInstance>(null);
  const proRef  = React.useRef<TextInputInstance>(null);
  const carbRef = React.useRef<TextInputInstance>(null);
  const fatRef  = React.useRef<TextInputInstance>(null);

  const hasInput = !!(inputCal || inputPro || inputCarb || inputFat);

  async function handleLog() {
    if (!onQuickLog || saving) return;
    setSaving(true);
    await onQuickLog({
      calories: inputCal  ? Number(inputCal)  : undefined,
      protein:  inputPro  ? Number(inputPro)  : undefined,
      carbs:    inputCarb ? Number(inputCarb) : undefined,
      fat:      inputFat  ? Number(inputFat)  : undefined,
    });
    setInputCal(''); setInputPro(''); setInputCarb(''); setInputFat('');
    setSaving(false);
  }

  const cells = [
    { key: 'calories', label: 'Calories', unit: 'kcal', glyph: 'flame' as GlyphName, color: MACRO_COLORS.calories,
      total: totals.calories, input: inputCal, setInput: setInputCal, ref: calRef },
    { key: 'protein',  label: 'Protein',  unit: 'g',    glyph: 'dumbbell' as GlyphName, color: MACRO_COLORS.protein,
      total: totals.protein,  input: inputPro, setInput: setInputPro, ref: proRef },
    { key: 'carbs',    label: 'Carbs',    unit: 'g',    glyph: 'bolt' as GlyphName, color: MACRO_COLORS.carbs,
      total: totals.carbs,    input: inputCarb, setInput: setInputCarb, ref: carbRef },
    { key: 'fat',      label: 'Fat',      unit: 'g',    glyph: 'egg' as GlyphName, color: MACRO_COLORS.fat,
      total: totals.fat,      input: inputFat, setInput: setInputFat, ref: fatRef },
  ] as const;

  return (
    <View style={[mt.card, { borderColor: theme.border, backgroundColor: theme.isDark ? '#1E1E1E' : '#FFFFFF' }]}>
      <View style={mt.grid}>
        {cells.map((cell, idx) => {
          const val    = Math.round(cell.total);
          const target = targets[cell.key as keyof MacroTargets];
          const pct    = Math.min((val + (Number(cell.input) || 0)) / target, 1);
          const isFocused = focused === cell.key;
          const displayVal = cell.input || (val > 0 ? String(val) : '');
          const isRight  = idx % 2 === 1;
          const isBottom = idx >= 2;

          return (
            <TouchableOpacity
              key={cell.key}
              style={[mt.cell,
                isRight  && { borderLeftColor: theme.border, borderLeftWidth: 1 },
                isBottom && { borderTopColor: theme.border, borderTopWidth: 1 },
                isFocused && { backgroundColor: cell.color + '12' },
              ]}
              onPress={() => (cell.ref as React.RefObject<TextInputInstance | null>).current?.focus()}
              activeOpacity={0.75}
            >
              <View style={mt.cellHeader}>
                <GlyphIcon name={cell.glyph} color={cell.color} size={16} inkColor={theme.text} />
                <Text style={[mt.cellLabel, { color: isFocused ? cell.color : theme.textSecondary, fontFamily: 'Inter_700Bold' }]}>
                  {cell.label}
                </Text>
              </View>
              <View style={mt.cellValRow}>
                <TextInput
                  ref={cell.ref as React.RefObject<TextInputInstance | null>}
                  style={[mt.cellInput, { color: displayVal ? cell.color : theme.textTertiary, fontFamily: 'SpaceGrotesk_700Bold' }]}
                  value={cell.input}
                  onChangeText={cell.setInput as (v: string) => void}
                  onFocus={() => setFocused(cell.key)}
                  onBlur={() => setFocused(null)}
                  placeholder={val > 0 ? String(val) : '—'}
                  placeholderTextColor={val > 0 ? cell.color : theme.textTertiary}
                  keyboardType="decimal-pad"
                />
                <Text style={[mt.cellUnit, { color: theme.textSecondary, fontFamily: 'Inter_400Regular' }]}>{cell.unit}</Text>
              </View>
              <View style={[mt.barTrack, { backgroundColor: theme.surfaceStrong }]}>
                <View style={[mt.barFill, { width: `${pct * 100}%` as any, backgroundColor: cell.color }]} />
              </View>
              <Text style={[mt.cellTarget, { color: theme.textSecondary, fontFamily: 'Inter_400Regular' }]}>
                / {target.toLocaleString()} {cell.unit}
              </Text>
              {isFocused && <View style={[mt.focusLine, { backgroundColor: cell.color }]} />}
            </TouchableOpacity>
          );
        })}
      </View>

      {hasInput && onQuickLog && (
        <>
          <View style={[mt.divider, { backgroundColor: theme.border }]} />
          <TouchableOpacity style={[mt.logBtn, { opacity: saving ? 0.5 : 1 }]} onPress={handleLog} disabled={saving} activeOpacity={0.85}>
            <Text style={[mt.logBtnText, { color: theme.text, fontFamily: 'Inter_900Black' }]}>
              {saving ? 'SAVING...' : 'LOG MACROS →'}
            </Text>
          </TouchableOpacity>
        </>
      )}
    </View>
  );
}

const mt = StyleSheet.create({
  card:       { marginHorizontal: 16, marginBottom: 10, borderWidth: 1, borderRadius: 18, overflow: 'hidden' },
  grid:       { flexDirection: 'row', flexWrap: 'wrap' },
  cell:       { width: '50%', padding: 14, gap: 6, position: 'relative' },
  cellHeader: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  cellLabel:  { fontSize: 9, letterSpacing: 1.5, textTransform: 'uppercase' },
  cellValRow: { flexDirection: 'row', alignItems: 'baseline', gap: 4 },
  cellInput:  { fontSize: 26, letterSpacing: -0.5, lineHeight: 30, minWidth: 50, paddingVertical: 0 },
  cellUnit:   { fontSize: 10 },
  barTrack:   { height: 4, borderRadius: 2, overflow: 'hidden' },
  barFill:    { height: '100%', borderRadius: 2 },
  cellTarget: { fontSize: 10 },
  focusLine:  { position: 'absolute', bottom: 0, left: 14, right: 14, height: 2, borderRadius: 1 },
  divider:    { height: 1 },
  logBtn:     { paddingVertical: 13, alignItems: 'center' },
  logBtnText: { fontSize: 11, letterSpacing: 3 },
});

const MEAL_TIME_GLYPHS: Record<string, GlyphName> = {
  morning: 'sun', brunch: 'egg', lunch: 'plate', evening: 'star', dinner: 'moon', snacks: 'apple',
};
const MEAL_ACCENT = '#F0A12E';

function FoodItemCard({ item, theme, onDelete, onUpdate }: {
  item: FoodItem; theme: any;
  onDelete?: () => void;
  onUpdate?: (patch: { calories?: number; protein?: number; fat?: number; carbs?: number }) => void;
}) {
  const [cal,  setCal]  = React.useState(item.calories != null ? String(Math.round(item.calories)) : '');
  const [pro,  setPro]  = React.useState(item.protein  != null ? String(Math.round(item.protein))  : '');
  const [carb, setCarb] = React.useState(item.carbs    != null ? String(Math.round(item.carbs))    : '');
  const [fat,  setFat]  = React.useState(item.fat      != null ? String(Math.round(item.fat))      : '');
  const [focused, setFocused] = React.useState<string | null>(null);
  const [saving, setSaving]   = React.useState(false);

  const calRef  = React.useRef<TextInputInstance>(null);
  const proRef  = React.useRef<TextInputInstance>(null);
  const carbRef = React.useRef<TextInputInstance>(null);
  const fatRef  = React.useRef<TextInputInstance>(null);

  const origCal  = item.calories != null ? String(Math.round(item.calories)) : '';
  const origPro  = item.protein  != null ? String(Math.round(item.protein))  : '';
  const origCarb = item.carbs    != null ? String(Math.round(item.carbs))    : '';
  const origFat  = item.fat      != null ? String(Math.round(item.fat))      : '';
  const isDirty  = cal !== origCal || pro !== origPro || carb !== origCarb || fat !== origFat;

  async function handleSave() {
    if (!onUpdate || saving) return;
    setSaving(true);
    await onUpdate({
      calories: cal  ? Number(cal)  : undefined,
      protein:  pro  ? Number(pro)  : undefined,
      carbs:    carb ? Number(carb) : undefined,
      fat:      fat  ? Number(fat)  : undefined,
    });
    setSaving(false);
  }

  const macroFields = [
    { key: 'cal',  label: 'CAL',   val: cal,  setVal: setCal,  ref: calRef,  unit: 'kcal', color: MACRO_COLORS.calories, glyph: 'flame' as GlyphName },
    { key: 'pro',  label: 'PRO',   val: pro,  setVal: setPro,  ref: proRef,  unit: 'g',    color: MACRO_COLORS.protein,  glyph: 'dumbbell' as GlyphName },
    { key: 'carb', label: 'CARBS', val: carb, setVal: setCarb, ref: carbRef, unit: 'g',    color: MACRO_COLORS.carbs,    glyph: 'bolt' as GlyphName },
    { key: 'fat',  label: 'FAT',   val: fat,  setVal: setFat,  ref: fatRef,  unit: 'g',    color: MACRO_COLORS.fat,      glyph: 'egg' as GlyphName },
  ];

  return (
    <View style={[fi.itemCard, { borderColor: theme.border, backgroundColor: theme.isDark ? '#1E1E1E' : '#FFFFFF' }]}>
      {/* Header */}
      <View style={fi.itemHeader}>
        <View style={[fi.mealTimeBadge, { backgroundColor: theme.surface }]}>
          <GlyphIcon name={MEAL_TIME_GLYPHS[item.mealTime] ?? 'plate'} color={MEAL_ACCENT} size={14} inkColor={theme.textSecondary} />
          <Text style={[fi.mealTimeText, { color: theme.textSecondary, fontFamily: 'Inter_700Bold' }]}>
            {item.mealTime.toUpperCase()}
          </Text>
        </View>
        <Text style={[fi.itemName, { color: theme.text, fontFamily: 'Inter_700Bold' }]} numberOfLines={1}>{item.name}</Text>
        {onDelete && (
          <TouchableOpacity onPress={onDelete} hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}>
            <Ionicons name="trash-outline" size={14} color={theme.textSecondary} />
          </TouchableOpacity>
        )}
      </View>

      <View style={[fi.itemDivider, { backgroundColor: theme.border }]} />

      {/* Tappable macro grid */}
      <View style={fi.macroGrid}>
        {macroFields.map((f, i) => {
          const isFocused = focused === f.key;
          return (
            <TouchableOpacity
              key={f.key}
              style={[fi.macroCell,
                i % 2 === 1 && { borderLeftColor: theme.border, borderLeftWidth: 1 },
                i >= 2      && { borderTopColor: theme.border, borderTopWidth: 1 },
                isFocused   && { backgroundColor: f.color + '12' },
              ]}
              onPress={() => f.ref.current?.focus()}
              activeOpacity={0.75}
            >
              <View style={fi.macroCellTop}>
                <GlyphIcon name={f.glyph} color={f.color} size={16} inkColor={theme.text} />
                <Text style={[fi.macroCellLabel, { color: isFocused ? f.color : theme.textSecondary, fontFamily: 'Inter_700Bold' }]}>
                  {f.label}
                </Text>
              </View>
              <View style={fi.macroCellInputRow}>
                <TextInput
                  ref={f.ref}
                  style={[fi.macroCellInput, { color: f.val ? f.color : theme.textTertiary, fontFamily: 'SpaceGrotesk_700Bold' }]}
                  value={f.val}
                  onChangeText={f.setVal}
                  onFocus={() => setFocused(f.key)}
                  onBlur={() => setFocused(null)}
                  placeholder="—"
                  placeholderTextColor={theme.textTertiary}
                  keyboardType="decimal-pad"
                />
                <Text style={[fi.macroCellUnit, { color: theme.textSecondary, fontFamily: 'Inter_400Regular' }]}>{f.unit}</Text>
              </View>
              {isFocused && (
                <View style={[fi.macroCellLine, { backgroundColor: f.color }]} />
              )}
            </TouchableOpacity>
          );
        })}
      </View>

      {/* Save button */}
      {isDirty && onUpdate && (
        <>
          <View style={[fi.itemDivider, { backgroundColor: theme.border }]} />
          <TouchableOpacity
            style={[fi.saveBtn, { opacity: saving ? 0.5 : 1 }]}
            onPress={handleSave}
            disabled={saving}
            activeOpacity={0.85}
          >
            <Text style={[fi.saveBtnText, { color: theme.text, fontFamily: 'Inter_900Black' }]}>
              {saving ? 'SAVING...' : 'SAVE CHANGES →'}
            </Text>
          </TouchableOpacity>
        </>
      )}
    </View>
  );
}

function MacroTotalsBar({ items, theme }: { items: FoodItem[]; theme: any }) {
  const totals = items.reduce(
    (acc, item) => ({
      calories: acc.calories + (item.calories ?? 0),
      protein:  acc.protein  + (item.protein  ?? 0),
      fat:      acc.fat      + (item.fat      ?? 0),
      carbs:    acc.carbs    + (item.carbs    ?? 0),
    }),
    { calories: 0, protein: 0, fat: 0, carbs: 0 }
  );

  const hasAny = items.some(i => i.calories != null || i.protein != null || i.fat != null || i.carbs != null);
  if (!hasAny) return null;

  const cols = [
    { label: 'CAL',   value: Math.round(totals.calories), unit: '',  color: MACRO_COLORS.calories },
    { label: 'PRO',   value: Math.round(totals.protein),  unit: 'g', color: MACRO_COLORS.protein },
    { label: 'CARBS', value: Math.round(totals.carbs),    unit: 'g', color: MACRO_COLORS.carbs },
    { label: 'FAT',   value: Math.round(totals.fat),      unit: 'g', color: MACRO_COLORS.fat },
  ];

  return (
    <View style={[fi.totalsBar, { borderColor: theme.border, backgroundColor: theme.isDark ? '#1E1E1E' : '#FFFFFF' }]}>
      <Text style={[fi.totalsLabel, { color: theme.textSecondary, fontFamily: 'Inter_700Bold' }]}>DAILY TOTAL</Text>
      <View style={fi.totalsRow}>
        {cols.map((t, i) => (
          <View key={t.label} style={[fi.totalCell, i < cols.length - 1 && { borderRightColor: theme.border, borderRightWidth: 1 }]}>
            <Text style={[fi.totalVal, { color: t.color, fontFamily: 'SpaceGrotesk_700Bold' }]}>
              {t.value}{t.unit}
            </Text>
            <Text style={[fi.totalCellLabel, { color: theme.textSecondary, fontFamily: 'Inter_700Bold' }]}>{t.label}</Text>
          </View>
        ))}
      </View>
    </View>
  );
}

const fi = StyleSheet.create({
  // item cards
  itemCard:        { marginHorizontal: 16, marginTop: 8, borderWidth: 1, borderRadius: 16, overflow: 'hidden' },
  itemHeader:      { flexDirection: 'row', alignItems: 'center', paddingHorizontal: 14, paddingVertical: 13, gap: 10 },
  mealTimeBadge:   { flexDirection: 'row', alignItems: 'center', gap: 4, paddingHorizontal: 8, paddingVertical: 4, borderRadius: 8 },
  mealTimeText:    { fontSize: 8, letterSpacing: 1.5 },
  itemName:        { flex: 1, fontSize: 14, letterSpacing: 0.2 },
  itemDivider:     { height: 1 },
  macroGrid:       { flexDirection: 'row', flexWrap: 'wrap' },
  macroCell:       { width: '50%', padding: 14, gap: 6, position: 'relative' },
  macroCellTop:    { flexDirection: 'row', alignItems: 'center', gap: 6 },
  macroCellLabel:  { fontSize: 9, letterSpacing: 1.5, textTransform: 'uppercase' },
  macroCellInputRow: { flexDirection: 'row', alignItems: 'baseline', gap: 3 },
  macroCellInput:  { fontSize: 24, letterSpacing: -0.5, minWidth: 50, paddingVertical: 0 },
  macroCellUnit:   { fontSize: 10 },
  macroCellLine:   { position: 'absolute', bottom: 0, left: 14, right: 14, height: 2, borderRadius: 1 },
  saveBtn:         { paddingVertical: 12, alignItems: 'center' },
  saveBtnText:     { fontSize: 10, letterSpacing: 3 },
  // totals bar
  totalsBar:      { marginHorizontal: 16, marginTop: 8, borderWidth: 1, borderRadius: 16, overflow: 'hidden' },
  totalsLabel:    { fontSize: 9, letterSpacing: 2.5, paddingHorizontal: 14, paddingTop: 12, paddingBottom: 8 },
  totalsRow:      { flexDirection: 'row', borderTopWidth: 1, borderTopColor: 'rgba(255,255,255,0.08)' },
  totalCell:      { flex: 1, alignItems: 'center', paddingVertical: 12, gap: 4 },
  totalVal:       { fontSize: 18 },
  totalCellLabel: { fontSize: 8, letterSpacing: 1.5 },
});

function QuestionCard({ glyph, color, label, sub, state, onAnswer, yesColor, noColor, theme }: {
  glyph: GlyphName;
  color: string;
  label: string;
  sub: string;
  state: boolean | null;
  onAnswer: (v: boolean) => void;
  yesColor: string;
  noColor: string;
  theme: any;
}) {
  const yesActive = state === true;
  const noActive  = state === false;

  return (
    <View style={[qcs.card, { backgroundColor: theme.card, borderColor: theme.border }]}>
      <View style={{ flexDirection: 'row', gap: 12, alignItems: 'flex-start' }}>
        <View style={qcs.iconBubble}>
          <GlyphIcon name={glyph} color={color} size={38} />
        </View>
        <View style={{ flex: 1 }}>
          <Text style={[qcs.label, { color: theme.text, fontFamily: 'Inter_900Black' }]}>{label}</Text>
          <Text style={[qcs.sub, { color: theme.textSecondary, fontFamily: 'Inter_500Medium' }]}>{sub}</Text>
          <View style={qcs.btnRow}>
            <TouchableOpacity
              style={[qcs.yesNoBtn, {
                backgroundColor: yesActive ? yesColor + '20' : 'transparent',
                borderColor: yesActive ? yesColor : theme.border,
              }]}
              onPress={() => onAnswer(true)}
              activeOpacity={0.75}
            >
              <Ionicons
                name={yesActive ? 'checkmark' : 'checkmark-outline'}
                size={14}
                color={yesActive ? yesColor : theme.textSecondary}
              />
              <Text style={[qcs.yesNoText, {
                color: yesActive ? yesColor : theme.textSecondary,
                fontFamily: 'Inter_900Black',
              }]}>YES</Text>
            </TouchableOpacity>
            <TouchableOpacity
              style={[qcs.yesNoBtn, {
                backgroundColor: noActive ? noColor + '20' : 'transparent',
                borderColor: noActive ? noColor : theme.border,
              }]}
              onPress={() => onAnswer(false)}
              activeOpacity={0.75}
            >
              <Ionicons
                name={noActive ? 'close' : 'close-outline'}
                size={14}
                color={noActive ? noColor : theme.textSecondary}
              />
              <Text style={[qcs.yesNoText, {
                color: noActive ? noColor : theme.textSecondary,
                fontFamily: 'Inter_900Black',
              }]}>NO</Text>
            </TouchableOpacity>
          </View>
        </View>
      </View>
    </View>
  );
}

const qcs = StyleSheet.create({
  card:       { marginHorizontal: 16, marginBottom: 10, borderWidth: 1, borderRadius: 16, padding: 14 },
  iconBubble: { width: 38, height: 38, borderRadius: 10, alignItems: 'center', justifyContent: 'center', flexShrink: 0 },
  label:      { fontSize: 12, letterSpacing: 1 },
  sub:        { fontSize: 10, letterSpacing: 0.2, marginTop: 2 },
  btnRow:     { flexDirection: 'row', gap: 8, marginTop: 10 },
  yesNoBtn:   { flex: 1, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 6, paddingVertical: 10, borderWidth: 1.5, borderRadius: 10 },
  yesNoText:  { fontSize: 11, letterSpacing: 1.5 },
});

function MealRow({ log, theme }: { log: FoodLog; theme: any }) {
  const time = log.createdAt
    ? new Date(log.createdAt).toLocaleTimeString('en-US', { hour: '2-digit', minute: '2-digit', hour12: false })
    : '';
  const isQuick = log.mode === 'simple';

  return (
    <View style={[mr.card, { borderColor: theme.border }]}>
      {/* ── Header ── */}
      <View style={mr.header}>
        <View style={[mr.badge, { backgroundColor: theme.text }]}>
          <Ionicons name="checkmark" size={9} color={theme.bg} />
        </View>
        <Text style={[mr.title, { color: theme.text, fontFamily: 'Inter_700Bold' }]}>
          {isQuick ? 'QUICK LOG' : 'NUTRITION LOG'}
        </Text>
        <View style={{ flex: 1 }} />
        {!!time && (
          <Text style={[mr.time, { color: theme.textSecondary, fontFamily: 'Inter_500Medium' }]}>{time}</Text>
        )}
        <View style={[mr.scorePill, { backgroundColor: theme.surfaceStrong }]}>
          <Text style={[mr.scoreText, { color: theme.text, fontFamily: 'SpaceGrotesk_700Bold' }]}>+{log.score}</Text>
        </View>
      </View>

      <View style={[mr.divider, { backgroundColor: theme.border }]} />

      {/* ── Quick log answers ── */}
      {isQuick && (
        <View style={mr.body}>
          <LogAnswerRow
            label="CORRECT MEAL"
            value={log.hadThreeMeals}
            positiveIsGood
            theme={theme}
          />
          <View style={[mr.rowSep, { backgroundColor: theme.border }]} />
          <LogAnswerRow
            label="JUNK FOOD"
            value={log.hadJunkFood}
            positiveIsGood={false}
            theme={theme}
          />
          {log.foodQuality != null && (
            <>
              <View style={[mr.rowSep, { backgroundColor: theme.border }]} />
              <View style={mr.answerRow}>
                <Text style={[mr.answerLabel, { color: theme.textSecondary, fontFamily: 'Inter_700Bold' }]}>FOOD QUALITY</Text>
                <View style={{ flexDirection: 'row', alignItems: 'baseline', gap: 5 }}>
                  <Text style={[mr.answerVal, { color: theme.text, fontFamily: 'SpaceGrotesk_700Bold' }]}>{log.foodQuality}/10</Text>
                  <Text style={[mr.answerSub, { color: theme.textSecondary, fontFamily: 'Inter_500Medium' }]}>{QUALITY_LABELS[log.foodQuality]}</Text>
                </View>
              </View>
            </>
          )}
        </View>
      )}

      {/* ── Detailed log stats ── */}
      {!isQuick && (
        <View style={mr.body}>
          {log.calories != null && (
            <LogStatRow label="CALORIES" value={Math.round(log.calories)} unit="kcal" target={log.calorieTarget != null ? Math.round(log.calorieTarget) : null} theme={theme} />
          )}
          {log.protein != null && (
            <>
              <View style={[mr.rowSep, { backgroundColor: theme.border }]} />
              <LogStatRow label="PROTEIN" value={Math.round(log.protein)} unit="g" target={log.proteinTarget != null ? Math.round(log.proteinTarget) : null} theme={theme} />
            </>
          )}
          {log.mealsLogged != null && (
            <>
              <View style={[mr.rowSep, { backgroundColor: theme.border }]} />
              <LogStatRow label="MEALS EATEN" value={log.mealsLogged} unit="" target={log.expectedMeals ?? null} theme={theme} />
            </>
          )}
          {log.junkMeals != null && (
            <>
              <View style={[mr.rowSep, { backgroundColor: theme.border }]} />
              <LogStatRow label="JUNK MEALS" value={log.junkMeals} unit="" target={null} theme={theme} />
            </>
          )}
          {!!log.notes && (
            <Text style={[mr.notes, { color: theme.textSecondary, fontFamily: 'Inter_400Regular', borderTopColor: theme.border }]}>{log.notes}</Text>
          )}
        </View>
      )}
    </View>
  );
}

function LogAnswerRow({ label, value, positiveIsGood, theme }: { label: string; value: boolean | null; positiveIsGood: boolean; theme: any }) {
  if (value === null) return null;
  const isGood = positiveIsGood ? value === true : value === false;
  const color  = isGood ? '#34C759' : '#FF453A';
  return (
    <View style={mr.answerRow}>
      <Text style={[mr.answerLabel, { color: theme.textSecondary, fontFamily: 'Inter_700Bold' }]}>{label}</Text>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 5 }}>
        <Ionicons name={isGood ? 'checkmark-circle' : 'close-circle'} size={13} color={color} />
        <Text style={[mr.answerVal, { color, fontFamily: 'SpaceGrotesk_700Bold' }]}>{value ? 'YES' : 'NO'}</Text>
      </View>
    </View>
  );
}

function LogStatRow({ label, value, unit, target, theme }: { label: string; value: number; unit: string; target: number | null; theme: any }) {
  return (
    <View style={mr.answerRow}>
      <Text style={[mr.answerLabel, { color: theme.textSecondary, fontFamily: 'Inter_700Bold' }]}>{label}</Text>
      <View style={{ flexDirection: 'row', alignItems: 'baseline', gap: 3 }}>
        <Text style={[mr.answerVal, { color: theme.text, fontFamily: 'SpaceGrotesk_700Bold' }]}>{value}</Text>
        {!!unit && <Text style={[mr.answerSub, { color: theme.textSecondary, fontFamily: 'Inter_500Medium' }]}>{unit}</Text>}
        {target != null && (
          <Text style={[mr.answerSub, { color: theme.textSecondary, fontFamily: 'Inter_500Medium' }]}>
            {' '}/ {target}{unit}
          </Text>
        )}
      </View>
    </View>
  );
}

const mr = StyleSheet.create({
  card:       { marginHorizontal: 16, marginTop: 10, borderWidth: 1, borderRadius: 12, overflow: 'hidden' },
  header:     { flexDirection: 'row', alignItems: 'center', paddingHorizontal: 14, paddingVertical: 12, gap: 8 },
  badge:      { width: 16, height: 16, borderRadius: 8, alignItems: 'center', justifyContent: 'center' },
  title:      { fontSize: 10, letterSpacing: 2 },
  time:       { fontSize: 10, letterSpacing: 0.5 },
  scorePill:  { paddingHorizontal: 8, paddingVertical: 3, borderRadius: 6 },
  scoreText:  { fontSize: 11 },
  divider:    { height: 1 },
  body:       { paddingHorizontal: 16, paddingVertical: 4 },
  answerRow:  { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', paddingVertical: 11 },
  answerLabel:{ fontSize: 9, letterSpacing: 2 },
  answerVal:  { fontSize: 13 },
  answerSub:  { fontSize: 10 },
  rowSep:     { height: 1 },
  notes:      { fontSize: 11, letterSpacing: 0.3, paddingTop: 10, paddingBottom: 6, borderTopWidth: 1, fontStyle: 'italic' },
});

const s = StyleSheet.create({
  safe: { flex: 1 },
  topBar: { flexDirection: 'row', alignItems: 'center', paddingHorizontal: 16, paddingTop: 4, paddingBottom: 6, gap: 10 },
  modeLabel: { fontSize: 10, letterSpacing: 1.5 },
  eatClean:  { fontSize: 22, letterSpacing: 2, marginTop: 2 },
  topIcon: { width: 32, height: 32, borderRadius: 16, borderWidth: 1, alignItems: 'center', justifyContent: 'center' },
  datesRow: { paddingHorizontal: 14, paddingBottom: 8 },
  scroll: { paddingBottom: 120 },
  tabToggle: { flexDirection: 'row', marginHorizontal: 16, marginBottom: 4, padding: 4, borderRadius: 14, height: 46, position: 'relative' },
  tabPill: { position: 'absolute', top: 4, left: 4, bottom: 4, borderRadius: 10 },
  tabBtn: { flex: 1, alignItems: 'center', justifyContent: 'center', zIndex: 1 },
  tabBtnText: { fontSize: 12, letterSpacing: 2 },
  sectionHeader: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'flex-end', paddingHorizontal: 24, paddingTop: 20, paddingBottom: 0 },
  sectionTitle: { fontSize: 9, letterSpacing: 3 },
  sectionCount: { fontSize: 9 },
  questionRow: { flexDirection: 'row', alignItems: 'center', gap: 16, paddingHorizontal: 24, paddingVertical: 16, borderTopWidth: 1 },
  checkbox: { width: 20, height: 20, borderWidth: 1.5, borderRadius: 0, alignItems: 'center', justifyContent: 'center' },
  qBox: { width: 20, height: 20, borderWidth: 1.5, alignItems: 'center', justifyContent: 'center' },
  qBoxNum: { fontSize: 11 },
  qInfo: { flex: 1, gap: 3 },
  qLabel: { fontSize: 14, letterSpacing: 0.3 },
  qSub: { fontSize: 10, letterSpacing: 0.5, fontStyle: 'italic' },
  qAnswer: { fontSize: 16 },
  picker: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, paddingHorizontal: 24, paddingVertical: 16, borderTopWidth: 1, borderBottomWidth: 1 },
  pickerChip: { width: 44, height: 44, borderWidth: 1.5, borderRadius: 0, alignItems: 'center', justifyContent: 'center' },
  pickerChipText: { fontSize: 14 },
  detailBlock: { marginHorizontal: 24, borderWidth: 1, marginTop: 16 },
  divider: { height: 1 },
  inputRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: 14, paddingVertical: 14 },
  inputLabel: { fontSize: 9, letterSpacing: 2, flex: 1 },
  inputPair: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  inputField: { fontSize: 18, width: 80, textAlign: 'right', borderBottomWidth: 1, paddingBottom: 2 },
  inputSep: { width: 1, height: 20 },
  targetBlock: { alignItems: 'flex-end', gap: 1 },
  targetLabel: { fontSize: 7, letterSpacing: 2 },
  targetField: { fontSize: 12, width: 48, textAlign: 'right' },
  notesInput: { marginHorizontal: 24, marginTop: 12, borderWidth: 1, padding: 14, fontSize: 12, letterSpacing: 1, minHeight: 60, textAlignVertical: 'top' },
  submitBtn:      { marginHorizontal: 16, marginTop: 14, paddingVertical: 14, alignItems: 'center', borderRadius: 12 },
  submitBtnText:  { fontSize: 10, letterSpacing: 4 },
  logFuelBtn:     { marginHorizontal: 16, marginTop: 14, paddingVertical: 15, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 10, borderRadius: 14 },
  logFuelBtnText: { fontSize: 12, letterSpacing: 3 },
  logFuelArrow:   { width: 22, height: 22, borderRadius: 11, alignItems: 'center', justifyContent: 'center' },
  // detailed form
  detailedWrap:     { paddingBottom: 8 },
  scoreSource:      { fontSize: 11, textAlign: 'center', marginTop: -6, marginBottom: 12, marginHorizontal: 24 },
  snapRow:          { flexDirection: 'row', marginHorizontal: 16, marginTop: 16, gap: 10 },
  snapBtn:          { flex: 1, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8, borderWidth: 1, borderRadius: 12, paddingVertical: 14, backgroundColor: 'transparent' },
  snapBtnText:      { fontSize: 11, letterSpacing: 2 },
  snapBtnSm:        { width: 48, alignItems: 'center', justifyContent: 'center', borderWidth: 1, borderRadius: 12 },
  orRow:            { flexDirection: 'row', alignItems: 'center', marginHorizontal: 16, marginVertical: 16, gap: 10 },
  orLine:           { flex: 1, height: 1 },
  orText:           { fontSize: 8, letterSpacing: 2 },
  foodNameBox:      { flexDirection: 'row', alignItems: 'center', marginHorizontal: 16, borderWidth: 1, borderRadius: 12, paddingHorizontal: 14, paddingVertical: 14, marginBottom: 16 },
  foodNameInput:    { flex: 1, fontSize: 15 },
  detailFieldLabel: { fontSize: 8, letterSpacing: 2.5, marginHorizontal: 16, marginBottom: 10 },
  mealTimeRow:      { paddingHorizontal: 16, gap: 8, marginBottom: 16 },
  mealChip:         { flexDirection: 'row', alignItems: 'center', gap: 6, paddingHorizontal: 12, paddingVertical: 9, borderWidth: 1, borderRadius: 10 },
  mealChipLabel:    { fontSize: 9, letterSpacing: 1.5 },
  macroGroup:       { marginHorizontal: 16, marginBottom: 8, borderWidth: 1, borderRadius: 14, overflow: 'hidden' },
  macroHairline:    { height: 1 },
  macroRow:         { flexDirection: 'row', alignItems: 'center', paddingHorizontal: 14, paddingVertical: 14, gap: 12 },
  macroIcon:        { fontSize: 18 },
  macroLabel:       { flex: 1, fontSize: 14 },
  macroInputWrap:   { flexDirection: 'row', alignItems: 'baseline', gap: 4 },
  macroInput:       { fontSize: 20, minWidth: 60, textAlign: 'right' },
  macroUnit:        { fontSize: 11 },
});
