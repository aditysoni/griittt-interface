// Log a gym workout: pick exercises from the library, enter sets with
// steppers (pre-filled from last time), tick a set to start the rest timer,
// save once. Replaces the old Strength-tab sheet that had three save buttons.

import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Alert, FlatList, Keyboard, KeyboardAvoidingView, Modal, Platform, ScrollView, StyleSheet,
  Text, TextInput, TouchableOpacity, Vibration, View,
} from 'react-native';
import { SafeAreaView, useSafeAreaInsets } from 'react-native-safe-area-context';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { Image } from 'expo-image';
import { Ionicons } from '@expo/vector-icons';
import * as Haptics from 'expo-haptics';
import { DarkBackground } from '../components/DarkBackground';
import { useTheme, AppTheme } from '../components/ThemeContext';
import { useAuth } from '../lib/auth';
import { BODY_PARTS, BodyPart, ExerciseEntry, strength, today } from '../lib/api';
import { EFFORTS, EffortKey } from '../lib/effort';
import {
  BODY_FILTERS, EQUIP_FILTERS, Exercise, bodyFilterFor, equipmentLabel, getExercise, imageUrl,
  muscleLabel, popularFor, searchExercises, strengthPartOf,
} from '../lib/exercises';
import {
  StatsMap, describeSets, fmtKg, isRecord, loadStats, recordWorkout, statKey,
} from '../lib/exerciseStats';

const WEIGHT_STEP = 2.5;
const DEFAULT_REST = 90;

type UISet = { w: string; r: string; done: boolean };
type Item = { uid: string; exerciseId?: string; name: string; sets: UISet[] };
type Styles = ReturnType<typeof makeStyles>;

let uidSeq = 0;
const uid = () => `x${++uidSeq}`;
const num = (s: string) => { const n = parseFloat(s.replace(',', '.')); return Number.isFinite(n) && n > 0 ? n : 0; };
const toEntrySets = (sets: UISet[]) => sets.map(s => ({ weight: num(s.w), reps: Math.round(num(s.r)) })).filter(s => s.reps > 0);
const shortDate = (d: string) => {
  const dt = new Date(`${d}T12:00:00`);
  return dt.toLocaleDateString(undefined, { day: 'numeric', month: 'short' });
};

export default function WorkoutScreen() {
  const router = useRouter();
  const { token } = useAuth();
  const { theme } = useTheme();
  const st = useMemo(() => makeStyles(theme), [theme]);
  const insets = useSafeAreaInsets();
  const params = useLocalSearchParams<{ body?: string; exercise?: string }>();
  const body = (BODY_PARTS.some(b => b.key === params.body) ? params.body : undefined) as BodyPart | undefined;

  const [stats, setStats] = useState<StatsMap>({});
  const [items, setItems] = useState<Item[]>([]);
  const [pickerOpen, setPickerOpen] = useState(false);
  const [saving, setSaving] = useState(false);
  // Pre-selected so saving stays one tap; it sets the session's intensity.
  const [effort, setEffort] = useState<EffortKey>('good');
  const [saved, setSaved] = useState<{ records: string[]; count: number } | null>(null);

  // Rest timer: an end time, so it stays right even if renders are delayed.
  const [restEnd, setRestEnd] = useState<number | null>(null);
  const [restLen, setRestLen] = useState(DEFAULT_REST);
  const [, setTick] = useState(0);

  // Typing a weight: keep the footer short so the sets stay visible above the keyboard.
  const [typing, setTyping] = useState(false);
  useEffect(() => {
    const show = Keyboard.addListener(Platform.OS === 'ios' ? 'keyboardWillShow' : 'keyboardDidShow', () => setTyping(true));
    const hide = Keyboard.addListener(Platform.OS === 'ios' ? 'keyboardWillHide' : 'keyboardDidHide', () => setTyping(false));
    return () => { show.remove(); hide.remove(); };
  }, []);

  const statsRef = useRef<StatsMap>({});
  statsRef.current = stats;

  useEffect(() => {
    let alive = true;
    loadStats(token, m => { if (alive) setStats(m); }).then(m => {
      if (!alive) return;
      setStats(prev => (Object.keys(prev).length ? prev : m));
      // Opened from an exercise page: start with that exercise.
      const ex = params.exercise ? getExercise(params.exercise) : undefined;
      if (ex) setItems([newItem(ex.id, ex.name, m)]);
    });
    return () => { alive = false; };
  }, [token]);

  useEffect(() => {
    if (restEnd == null) return;
    const t = setInterval(() => {
      if (Date.now() >= restEnd) {
        setRestEnd(null);
        Vibration.vibrate(400);
        Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => {});
      } else setTick(x => x + 1);
    }, 250);
    return () => clearInterval(t);
  }, [restEnd]);

  const restLeft = restEnd ? Math.max(0, Math.ceil((restEnd - Date.now()) / 1000)) : 0;
  const startRest = (secs = restLen) => { setRestLen(secs); setRestEnd(Date.now() + secs * 1000); };

  function newItem(exerciseId: string | undefined, name: string, m: StatsMap): Item {
    const stat = m[statKey({ exerciseId, name })];
    const sets: UISet[] = stat?.lastSets.length
      ? stat.lastSets.map(s => ({ w: s.weight ? fmtKg(s.weight) : '', r: String(s.reps), done: false }))
      : [0, 1, 2].map(() => ({ w: '', r: '10', done: false }));
    return { uid: uid(), exerciseId, name, sets };
  }

  const addExercise = (exerciseId: string | undefined, name: string) => {
    setItems(prev => [...prev, newItem(exerciseId, name, statsRef.current)]);
    setPickerOpen(false);
  };

  const updateSet = (u: string, i: number, patch: Partial<UISet>) =>
    setItems(prev => prev.map(it => it.uid !== u ? it : { ...it, sets: it.sets.map((s, j) => (j === i ? { ...s, ...patch } : s)) }));

  const toggleDone = (u: string, i: number) => {
    const it = items.find(x => x.uid === u);
    const set = it?.sets[i];
    if (!set) return;
    if (!set.done && !(num(set.r) > 0)) { Alert.alert('Add reps first', 'How many reps did you do in this set?'); return; }
    updateSet(u, i, { done: !set.done });
    if (!set.done) {
      Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {});
      startRest();
    }
  };

  const addSet = (u: string) => setItems(prev => prev.map(it => {
    if (it.uid !== u) return it;
    const last = it.sets[it.sets.length - 1] ?? { w: '', r: '10' };
    return { ...it, sets: [...it.sets, { w: last.w, r: last.r, done: false }] };
  }));
  const removeSet = (u: string) => setItems(prev => prev.map(it => (it.uid !== u || it.sets.length <= 1 ? it : { ...it, sets: it.sets.slice(0, -1) })));
  const addWeightToAll = (u: string, kg: number) => setItems(prev => prev.map(it => it.uid !== u ? it
    : { ...it, sets: it.sets.map(s => (s.done ? s : { ...s, w: fmtKg(num(s.w) + kg) })) }));
  const removeExercise = (u: string, name: string) => Alert.alert(`Remove ${name}?`, 'Its sets will not be saved.', [
    { text: 'Keep', style: 'cancel' },
    { text: 'Remove', style: 'destructive', onPress: () => setItems(prev => prev.filter(it => it.uid !== u)) },
  ]);

  const entries: ExerciseEntry[] = items
    .map(it => ({ name: it.name, ...(it.exerciseId ? { exerciseId: it.exerciseId } : {}), sets: toEntrySets(it.sets) }))
    .filter(e => e.sets.length > 0);
  const setCount = entries.reduce((n, e) => n + e.sets.length, 0);

  function close() {
    if (!entries.length || saved) { router.back(); return; }
    Alert.alert('Leave without saving?', 'This workout will be lost.', [
      { text: 'Keep logging', style: 'cancel' },
      { text: 'Discard', style: 'destructive', onPress: () => router.back() },
    ]);
  }

  async function save() {
    if (!token || !entries.length) return;
    // File the session under the body part it was started from, otherwise the most common one.
    const parts = items.map(it => (it.exerciseId ? getExercise(it.exerciseId) : undefined)).filter(Boolean).map(e => strengthPartOf(e!));
    const counts = parts.reduce<Record<string, number>>((m, p) => ({ ...m, [p]: (m[p] ?? 0) + 1 }), {});
    const part = body ?? ((Object.entries(counts).sort((a, b) => b[1] - a[1])[0]?.[0] as BodyPart | undefined) ?? 'chest');
    setSaving(true);
    try {
      const date = today();
      await strength.log(token, {
        mode: 'detailed',
        date,
        category: 'strength',
        bodyPart: part,
        activity: BODY_PARTS.find(b => b.key === part)?.label.toLowerCase(),
        intensity: EFFORTS.find(x => x.key === effort)!.intensity,
        exercises: entries,
        streak: 0,
      });
      const records = await recordWorkout(date, entries, statsRef.current);
      setRestEnd(null);
      Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => {});
      setSaved({ records, count: entries.length });
    } catch (err: any) {
      Alert.alert("Couldn't save", err?.message ?? 'Check your connection and try again.');
    } finally {
      setSaving(false);
    }
  }

  const title = body ? `${BODY_PARTS.find(b => b.key === body)!.label} WORKOUT` : 'WORKOUT';

  if (saved) {
    return (
      <DarkBackground>
        <SafeAreaView style={[st.flex, st.doneWrap]}>
          <View style={st.doneIcon}><Ionicons name="checkmark" size={40} color={theme.bg} /></View>
          <Text style={st.doneTitle}>Workout saved</Text>
          <Text style={st.doneSub}>
            {saved.count} exercise{saved.count === 1 ? '' : 's'} · {setCount} set{setCount === 1 ? '' : 's'} · {EFFORTS.find(x => x.key === effort)!.emoji} {EFFORTS.find(x => x.key === effort)!.label}
          </Text>
          {saved.records.length > 0 && (
            <View style={st.recordBox}>
              <Text style={st.recordHead}>🏆 NEW BEST{saved.records.length > 1 ? 'S' : ''}</Text>
              {saved.records.map(n => <Text key={n} style={st.recordName}>{n}</Text>)}
            </View>
          )}
          <TouchableOpacity style={st.primaryBtn} onPress={() => router.back()} activeOpacity={0.85}>
            <Text style={st.primaryText}>Done</Text>
          </TouchableOpacity>
        </SafeAreaView>
      </DarkBackground>
    );
  }

  return (
    <DarkBackground>
      <SafeAreaView style={st.flex} edges={['top']}>
        <View style={[st.topBar, { borderBottomColor: theme.border }]}>
          <TouchableOpacity onPress={close} hitSlop={10} accessibilityLabel="Close">
            <Ionicons name="close" size={24} color={theme.text} />
          </TouchableOpacity>
          <Text style={st.topTitle}>{title}</Text>
          <TouchableOpacity onPress={() => (restEnd ? setRestEnd(null) : startRest())} hitSlop={10} accessibilityLabel="Rest timer">
            <Ionicons name="timer-outline" size={22} color={theme.text} />
          </TouchableOpacity>
        </View>

        <KeyboardAvoidingView style={st.flex} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
          <ScrollView style={st.flex} contentContainerStyle={st.body} keyboardShouldPersistTaps="handled" keyboardDismissMode="on-drag">
            {items.length === 0 ? (
              <EmptyStart body={body} onPick={addExercise} onBrowse={() => setPickerOpen(true)} st={st} theme={theme} />
            ) : (
              <>
                <Text style={st.hint}>Tick a set when it's done to start your rest timer.</Text>
                {items.map(it => (
                  <ExerciseCard
                    key={it.uid}
                    item={it}
                    stat={stats[statKey(it)]}
                    st={st}
                    theme={theme}
                    onOpen={() => it.exerciseId && router.push(`/exercises/${it.exerciseId}`)}
                    onChange={(i, p) => updateSet(it.uid, i, p)}
                    onToggle={i => toggleDone(it.uid, i)}
                    onAddSet={() => addSet(it.uid)}
                    onRemoveSet={() => removeSet(it.uid)}
                    onBump={kg => addWeightToAll(it.uid, kg)}
                    onRemove={() => removeExercise(it.uid, it.name)}
                  />
                ))}
                <TouchableOpacity style={st.addExBtn} onPress={() => setPickerOpen(true)} activeOpacity={0.8}>
                  <Ionicons name="add" size={18} color={theme.text} />
                  <Text style={st.addExText}>Add exercise</Text>
                </TouchableOpacity>
              </>
            )}
          </ScrollView>

          <View style={[st.footer, { paddingBottom: Math.max(insets.bottom, 12) }]}>
            {restEnd != null && (
              <View style={st.restBar}>
                <View style={st.flex}>
                  <Text style={st.restTime}>{Math.floor(restLeft / 60)}:{String(restLeft % 60).padStart(2, '0')}</Text>
                  <Text style={st.restLabel}>Rest</Text>
                </View>
                <TouchableOpacity onPress={() => setRestEnd(e => (e ? Math.max(Date.now() + 1000, e - 15000) : e))} style={st.restBtn} hitSlop={6}>
                  <Text style={st.restBtnText}>−15s</Text>
                </TouchableOpacity>
                <TouchableOpacity onPress={() => setRestEnd(e => (e ? e + 15000 : e))} style={st.restBtn} hitSlop={6}>
                  <Text style={st.restBtnText}>+15s</Text>
                </TouchableOpacity>
                <TouchableOpacity onPress={() => setRestEnd(null)} style={[st.restBtn, st.restSkip]} hitSlop={6}>
                  <Text style={[st.restBtnText, { color: theme.bg }]}>Skip</Text>
                </TouchableOpacity>
              </View>
            )}
            {entries.length > 0 && !typing && (
              <View style={st.effortWrap}>
                <Text style={st.effortQ}>How hard was it?</Text>
                <View style={st.effortRow}>
                  {EFFORTS.map(x => {
                    const on = x.key === effort;
                    return (
                      <TouchableOpacity
                        key={x.key}
                        onPress={() => { setEffort(x.key); Haptics.selectionAsync().catch(() => {}); }}
                        style={[st.effort, on ? { backgroundColor: theme.text, borderColor: theme.text } : { borderColor: theme.border }]}
                        accessibilityState={{ selected: on }}
                        accessibilityLabel={`Effort: ${x.label}`}
                      >
                        <Text style={st.effortEmoji}>{x.emoji}</Text>
                        <Text numberOfLines={1} style={[st.effortLabel, { color: on ? theme.bg : theme.textSecondary }]}>{x.label}</Text>
                      </TouchableOpacity>
                    );
                  })}
                </View>
              </View>
            )}
            <TouchableOpacity
              style={[st.primaryBtn, { opacity: entries.length && !saving ? 1 : 0.4 }]}
              onPress={save}
              disabled={!entries.length || saving}
              activeOpacity={0.85}
            >
              <Text style={st.primaryText}>
                {saving ? 'Saving…' : entries.length ? `Save workout · ${setCount} set${setCount === 1 ? '' : 's'}` : 'Add an exercise to save'}
              </Text>
            </TouchableOpacity>
          </View>
        </KeyboardAvoidingView>

        <ExercisePicker
          open={pickerOpen}
          body={body}
          added={new Set(items.map(it => statKey(it)))}
          onClose={() => setPickerOpen(false)}
          onPick={addExercise}
          st={st}
          theme={theme}
        />
      </SafeAreaView>
    </DarkBackground>
  );
}

/** First screen: a few popular moves for the body part, one tap each, so it's never a blank page. */
function EmptyStart({ body, onPick, onBrowse, st, theme }: {
  body?: BodyPart; onPick: (id: string, name: string) => void; onBrowse: () => void; st: Styles; theme: AppTheme;
}) {
  const list = useMemo(() => popularFor(bodyFilterFor(body)).slice(0, 6), [body]);
  return (
    <View>
      <Text style={st.emptyTitle}>What are you doing first?</Text>
      <Text style={st.emptySub}>Tap an exercise to add it. Your last weights fill in automatically.</Text>
      {list.map(e => (
        <TouchableOpacity key={e.id} style={st.pickRow} onPress={() => onPick(e.id, e.name)} activeOpacity={0.7}>
          <Thumb e={e} st={st} theme={theme} />
          <View style={st.flex}>
            <Text style={st.pickName} numberOfLines={1}>{e.name}</Text>
            <Text style={st.pickMeta} numberOfLines={1}>{muscleLabel(e.primary[0] ?? '')} · {equipmentLabel(e.equipment)}</Text>
          </View>
          <Ionicons name="add-circle" size={26} color={theme.text} />
        </TouchableOpacity>
      ))}
      <TouchableOpacity style={st.addExBtn} onPress={onBrowse} activeOpacity={0.8}>
        <Ionicons name="search" size={16} color={theme.text} />
        <Text style={st.addExText}>Search all exercises</Text>
      </TouchableOpacity>
    </View>
  );
}

function ExerciseCard({ item, stat, st, theme, onOpen, onChange, onToggle, onAddSet, onRemoveSet, onBump, onRemove }: {
  item: Item; stat?: StatsMap[string]; st: Styles; theme: AppTheme;
  onOpen: () => void; onChange: (i: number, p: Partial<UISet>) => void; onToggle: (i: number) => void;
  onAddSet: () => void; onRemoveSet: () => void; onBump: (kg: number) => void; onRemove: () => void;
}) {
  const ex = item.exerciseId ? getExercise(item.exerciseId) : undefined;
  // Every rep at one weight last time (8+ reps a set): suggest a small step up.
  const last = stat?.lastSets ?? [];
  const sameWeight = last.length > 0 && last.every(s => s.weight === last[0].weight) && last[0].weight > 0;
  const suggestUp = sameWeight && last.every(s => s.reps >= 8) && item.sets.some(s => !s.done && num(s.w) === last[0].weight);
  const recordAt = item.sets.findIndex(s => isRecord({ weight: num(s.w), reps: Math.round(num(s.r)) }, stat));

  return (
    <View style={st.card}>
      <View style={st.cardHead}>
        <TouchableOpacity style={st.cardTitle} onPress={onOpen} activeOpacity={ex ? 0.7 : 1}>
          {ex && <Thumb e={ex} st={st} theme={theme} small />}
          <View style={st.flex}>
            <Text style={st.cardName} numberOfLines={2}>{item.name}</Text>
            <Text style={st.lastTime} numberOfLines={2}>
              {stat ? `Last time (${shortDate(stat.lastDate)}): ${describeSets(stat.lastSets)}` : 'First time logging this'}
              {stat && stat.bestWeight > 0 ? ` · Best ${fmtKg(stat.bestWeight)} kg` : ''}
            </Text>
          </View>
        </TouchableOpacity>
        <TouchableOpacity onPress={onRemove} hitSlop={10} accessibilityLabel={`Remove ${item.name}`}>
          <Ionicons name="trash-outline" size={18} color={theme.textTertiary} />
        </TouchableOpacity>
      </View>

      {suggestUp && (
        <TouchableOpacity style={st.suggest} onPress={() => onBump(WEIGHT_STEP)} activeOpacity={0.8}>
          <Ionicons name="trending-up" size={16} color={theme.success} />
          <Text style={st.suggestText}>
            You hit every rep last time. Try {fmtKg(last[0].weight + WEIGHT_STEP)} kg today?
          </Text>
          <Text style={st.suggestCta}>Apply</Text>
        </TouchableOpacity>
      )}

      <View style={st.colHead}>
        <Text style={[st.colLabel, { width: 28 }]}>SET</Text>
        <Text style={[st.colLabel, st.flex]}>KG</Text>
        <Text style={[st.colLabel, st.flex]}>REPS</Text>
        <View style={{ width: 40 }} />
      </View>
      {item.sets.map((s, i) => (
        <View key={i} style={[st.setRow, s.done && { opacity: 0.6 }]}>
          <View style={st.setIdx}>
            {i === recordAt
              ? <Ionicons name="trophy" size={16} color={theme.warning} accessibilityLabel="New best" />
              : <Text style={st.setIdxText}>{i + 1}</Text>}
          </View>
          <Stepper value={s.w} placeholder="—" step={WEIGHT_STEP} decimal onChange={w => onChange(i, { w })} st={st} theme={theme} />
          <Stepper value={s.r} placeholder="0" step={1} onChange={r => onChange(i, { r })} st={st} theme={theme} />
          <TouchableOpacity
            onPress={() => onToggle(i)}
            style={[st.check, s.done ? { backgroundColor: theme.success, borderColor: theme.success } : { borderColor: theme.borderStrong }]}
            accessibilityLabel={s.done ? `Set ${i + 1} done` : `Mark set ${i + 1} done`}
          >
            <Ionicons name="checkmark" size={18} color={s.done ? '#FFFFFF' : theme.textTertiary} />
          </TouchableOpacity>
        </View>
      ))}
      {recordAt >= 0 && <Text style={st.recordLine}>🏆 New best on this exercise</Text>}

      <View style={st.setActions}>
        <TouchableOpacity onPress={onAddSet} hitSlop={8} style={st.setAction}>
          <Ionicons name="add" size={16} color={theme.text} />
          <Text style={st.setActionText}>Add set</Text>
        </TouchableOpacity>
        {item.sets.length > 1 && (
          <TouchableOpacity onPress={onRemoveSet} hitSlop={8} style={st.setAction}>
            <Ionicons name="remove" size={16} color={theme.textSecondary} />
            <Text style={[st.setActionText, { color: theme.textSecondary }]}>Remove set</Text>
          </TouchableOpacity>
        )}
      </View>
    </View>
  );
}

/** −  value  +  : tap the number to type, tap the buttons to nudge. Blank weight = bodyweight. */
function Stepper({ value, placeholder, step, decimal, onChange, st, theme }: {
  value: string; placeholder: string; step: number; decimal?: boolean;
  onChange: (v: string) => void; st: Styles; theme: AppTheme;
}) {
  const nudge = (d: number) => {
    const next = Math.max(0, num(value) + d);
    onChange(next === 0 ? '' : decimal ? fmtKg(next) : String(Math.round(next)));
    Haptics.selectionAsync().catch(() => {});
  };
  return (
    <View style={st.stepper}>
      <TouchableOpacity onPress={() => nudge(-step)} style={st.stepBtn} hitSlop={4} accessibilityLabel="Less">
        <Ionicons name="remove" size={16} color={theme.textSecondary} />
      </TouchableOpacity>
      <TextInput
        value={value}
        onChangeText={t => onChange(t.replace(decimal ? /[^0-9.,]/g : /[^0-9]/g, ''))}
        placeholder={placeholder}
        placeholderTextColor={theme.textTertiary}
        keyboardType={decimal ? 'decimal-pad' : 'number-pad'}
        selectTextOnFocus
        style={st.stepInput}
        maxLength={5}
      />
      <TouchableOpacity onPress={() => nudge(step)} style={st.stepBtn} hitSlop={4} accessibilityLabel="More">
        <Ionicons name="add" size={16} color={theme.textSecondary} />
      </TouchableOpacity>
    </View>
  );
}

function ExercisePicker({ open, body, added, onClose, onPick, st, theme }: {
  open: boolean; body?: BodyPart; added: Set<string>;
  onClose: () => void; onPick: (id: string | undefined, name: string) => void; st: Styles; theme: AppTheme;
}) {
  const [q, setQ] = useState('');
  useEffect(() => { if (!open) setQ(''); }, [open]);
  const query = q.trim();

  const list = useMemo(() => {
    if (query) {
      return searchExercises({ query, body: BODY_FILTERS[0], equip: EQUIP_FILTERS[0], level: 'any', popularOnly: false }).slice(0, 60);
    }
    const mine = popularFor(bodyFilterFor(body));
    const ids = new Set(mine.map(e => e.id));
    return [...mine, ...popularFor('all').filter(e => !ids.has(e.id))];
  }, [query, body]);

  const exact = list.some(e => e.name.toLowerCase() === query.toLowerCase());

  return (
    <Modal visible={open} animationType="slide" presentationStyle="pageSheet" onRequestClose={onClose}>
      <View style={[st.flex, { backgroundColor: theme.bg }]}>
        <View style={st.pickerHead}>
          <Text style={st.pickerTitle}>Add exercise</Text>
          <TouchableOpacity onPress={onClose} hitSlop={10}><Text style={st.link}>Cancel</Text></TouchableOpacity>
        </View>
        <View style={st.searchWrap}>
          <Ionicons name="search" size={18} color={theme.textTertiary} />
          <TextInput
            value={q}
            onChangeText={setQ}
            placeholder="Search exercises"
            placeholderTextColor={theme.textTertiary}
            style={st.searchInput}
            autoCorrect={false}
            autoFocus={false}
            returnKeyType="search"
          />
          {q.length > 0 && (
            <TouchableOpacity onPress={() => setQ('')} hitSlop={10}>
              <Ionicons name="close-circle" size={20} color={theme.textTertiary} />
            </TouchableOpacity>
          )}
        </View>
        <FlatList
          data={list}
          keyExtractor={e => e.id}
          keyboardShouldPersistTaps="handled"
          keyboardDismissMode="on-drag"
          contentContainerStyle={{ paddingHorizontal: 16, paddingBottom: 40 }}
          ListHeaderComponent={
            <>
              {query.length > 1 && !exact && (
                <TouchableOpacity style={st.pickRow} onPress={() => onPick(undefined, query)} activeOpacity={0.7}>
                  <View style={[st.thumb, { alignItems: 'center', justifyContent: 'center' }]}>
                    <Ionicons name="create-outline" size={20} color={theme.text} />
                  </View>
                  <View style={st.flex}>
                    <Text style={st.pickName} numberOfLines={1}>Add “{query}”</Text>
                    <Text style={st.pickMeta}>Your own exercise</Text>
                  </View>
                  <Ionicons name="add-circle" size={26} color={theme.text} />
                </TouchableOpacity>
              )}
              <Text style={st.section}>{query ? 'RESULTS' : body ? `POPULAR · ${BODY_PARTS.find(b => b.key === body)!.label}` : 'POPULAR'}</Text>
            </>
          }
          renderItem={({ item: e }) => {
            const isAdded = added.has(e.id);
            return (
              <TouchableOpacity style={st.pickRow} onPress={() => onPick(e.id, e.name)} activeOpacity={0.7}>
                <Thumb e={e} st={st} theme={theme} />
                <View style={st.flex}>
                  <Text style={st.pickName} numberOfLines={1}>{e.name}</Text>
                  <Text style={st.pickMeta} numberOfLines={1}>{muscleLabel(e.primary[0] ?? '')} · {equipmentLabel(e.equipment)}</Text>
                </View>
                <Ionicons name={isAdded ? 'checkmark-circle' : 'add-circle'} size={26} color={isAdded ? theme.success : theme.text} />
              </TouchableOpacity>
            );
          }}
          ListEmptyComponent={query.length <= 1 ? undefined : <Text style={st.pickMeta}>No matches in the library.</Text>}
        />
      </View>
    </Modal>
  );
}

function Thumb({ e, st, theme, small }: { e: Exercise; st: Styles; theme: AppTheme; small?: boolean }) {
  return (
    <View style={[st.thumb, small && st.thumbSmall]}>
      {e.images[0]
        ? <Image source={imageUrl(e.images[0])} style={StyleSheet.absoluteFill} contentFit="cover" transition={120} />
        : <Ionicons name="barbell-outline" size={18} color={theme.textTertiary} />}
    </View>
  );
}

const makeStyles = (t: AppTheme) => StyleSheet.create({
  flex: { flex: 1 },
  topBar: { flexDirection: 'row', alignItems: 'center', paddingHorizontal: 16, paddingBottom: 12, borderBottomWidth: 1 },
  topTitle: { flex: 1, textAlign: 'center', fontSize: 14, letterSpacing: 2, color: t.text, fontFamily: 'Inter_900Black' },
  body: { padding: 16, paddingBottom: 24 },
  hint: { fontSize: 12, color: t.textTertiary, fontFamily: 'Inter_500Medium', marginBottom: 12 },

  emptyTitle: { fontSize: 24, color: t.text, fontFamily: 'BricolageGrotesque_800ExtraBold', marginTop: 4 },
  emptySub: { fontSize: 14, color: t.textSecondary, fontFamily: 'Inter_500Medium', marginTop: 6, marginBottom: 12, lineHeight: 20 },

  card: { backgroundColor: t.card, borderRadius: 18, borderWidth: 1, borderColor: t.border, padding: 14, marginBottom: 12 },
  cardHead: { flexDirection: 'row', alignItems: 'flex-start', gap: 10 },
  cardTitle: { flex: 1, flexDirection: 'row', alignItems: 'center', gap: 10 },
  cardName: { fontSize: 16, color: t.text, fontFamily: 'Inter_800ExtraBold' },
  lastTime: { fontSize: 12, color: t.textSecondary, fontFamily: 'Inter_500Medium', marginTop: 3, lineHeight: 16 },

  suggest: {
    flexDirection: 'row', alignItems: 'center', gap: 8, marginTop: 12, padding: 10,
    borderRadius: 12, backgroundColor: t.accentSoft,
  },
  suggestText: { flex: 1, fontSize: 13, color: t.text, fontFamily: 'Inter_600SemiBold', lineHeight: 18 },
  suggestCta: { fontSize: 13, color: t.text, fontFamily: 'Inter_800ExtraBold', textDecorationLine: 'underline' },

  colHead: { flexDirection: 'row', alignItems: 'center', gap: 8, marginTop: 14, marginBottom: 4 },
  colLabel: { fontSize: 10, letterSpacing: 1.5, color: t.textTertiary, fontFamily: 'Inter_700Bold', textAlign: 'center' },
  setRow: { flexDirection: 'row', alignItems: 'center', gap: 8, marginTop: 6 },
  setIdx: { width: 28, alignItems: 'center' },
  setIdxText: { fontSize: 14, color: t.textSecondary, fontFamily: 'SpaceGrotesk_700Bold' },
  stepper: {
    flex: 1, flexDirection: 'row', alignItems: 'center', height: 44, borderRadius: 12,
    backgroundColor: t.overlayMid, overflow: 'hidden',
  },
  stepBtn: { width: 32, height: 44, alignItems: 'center', justifyContent: 'center' },
  stepInput: {
    flex: 1, minWidth: 0, textAlign: 'center', fontSize: 17, color: t.text,
    fontFamily: 'SpaceGrotesk_700Bold', paddingVertical: 0,
  },
  check: { width: 40, height: 40, borderRadius: 20, borderWidth: 1.5, alignItems: 'center', justifyContent: 'center' },
  recordLine: { fontSize: 12, color: t.warning, fontFamily: 'Inter_700Bold', marginTop: 8, marginLeft: 36 },
  setActions: { flexDirection: 'row', gap: 20, marginTop: 12, marginLeft: 36 },
  setAction: { flexDirection: 'row', alignItems: 'center', gap: 4 },
  setActionText: { fontSize: 13, color: t.text, fontFamily: 'Inter_700Bold' },

  addExBtn: {
    flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 6, height: 50, marginTop: 8,
    borderRadius: 16, borderWidth: 1, borderStyle: 'dashed', borderColor: t.borderStrong,
  },
  addExText: { fontSize: 15, color: t.text, fontFamily: 'Inter_700Bold' },

  footer: { paddingHorizontal: 16, paddingTop: 10, borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: t.border, backgroundColor: t.bg },
  restBar: {
    flexDirection: 'row', alignItems: 'center', gap: 8, marginBottom: 10, padding: 10, paddingLeft: 14,
    borderRadius: 16, backgroundColor: t.cardElevated,
  },
  restTime: { fontSize: 26, color: t.text, fontFamily: 'SpaceGrotesk_700Bold' },
  restLabel: { fontSize: 11, color: t.textTertiary, fontFamily: 'Inter_600SemiBold', marginTop: -2 },
  restBtn: { height: 38, paddingHorizontal: 12, borderRadius: 12, backgroundColor: t.overlayMid, justifyContent: 'center' },
  restSkip: { backgroundColor: t.text },
  restBtnText: { fontSize: 13, color: t.text, fontFamily: 'Inter_800ExtraBold' },
  effortWrap: { marginBottom: 10 },
  effortQ: { fontSize: 12, color: t.textSecondary, fontFamily: 'Inter_700Bold', marginBottom: 8 },
  effortRow: { flexDirection: 'row', gap: 8 },
  effort: { flex: 1, height: 52, borderRadius: 14, borderWidth: 1, alignItems: 'center', justifyContent: 'center', gap: 2 },
  effortEmoji: { fontSize: 18 },
  effortLabel: { fontSize: 11, fontFamily: 'Inter_700Bold' },
  primaryBtn: { height: 54, borderRadius: 16, backgroundColor: t.text, alignItems: 'center', justifyContent: 'center', alignSelf: 'stretch' },
  primaryText: { fontSize: 16, color: t.bg, fontFamily: 'Inter_800ExtraBold' },

  doneWrap: { alignItems: 'center', justifyContent: 'center', paddingHorizontal: 24, gap: 10 },
  doneIcon: { width: 80, height: 80, borderRadius: 40, backgroundColor: t.success, alignItems: 'center', justifyContent: 'center', marginBottom: 8 },
  doneTitle: { fontSize: 28, color: t.text, fontFamily: 'BricolageGrotesque_800ExtraBold' },
  doneSub: { fontSize: 15, color: t.textSecondary, fontFamily: 'Inter_500Medium', marginBottom: 12 },
  recordBox: { alignSelf: 'stretch', padding: 16, borderRadius: 16, backgroundColor: t.card, gap: 4, marginBottom: 12 },
  recordHead: { fontSize: 11, letterSpacing: 2, color: t.warning, fontFamily: 'Inter_800ExtraBold', marginBottom: 4 },
  recordName: { fontSize: 15, color: t.text, fontFamily: 'Inter_700Bold' },

  pickerHead: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', padding: 16, paddingTop: 20 },
  pickerTitle: { fontSize: 22, color: t.text, fontFamily: 'BricolageGrotesque_800ExtraBold' },
  link: { fontSize: 15, color: t.text, fontFamily: 'Inter_700Bold' },
  searchWrap: {
    flexDirection: 'row', alignItems: 'center', gap: 10, height: 46, borderRadius: 14, marginHorizontal: 16,
    paddingHorizontal: 14, backgroundColor: t.card, borderWidth: 1, borderColor: t.border,
  },
  searchInput: { flex: 1, fontSize: 16, color: t.text, fontFamily: 'Inter_500Medium', paddingVertical: 0 },
  section: { fontSize: 11, letterSpacing: 1.5, color: t.textTertiary, fontFamily: 'Inter_700Bold', marginTop: 16, marginBottom: 4 },
  pickRow: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 8 },
  pickName: { fontSize: 15, color: t.text, fontFamily: 'Inter_700Bold' },
  pickMeta: { fontSize: 12, color: t.textSecondary, fontFamily: 'Inter_500Medium', marginTop: 2 },
  thumb: { width: 52, height: 52, borderRadius: 12, overflow: 'hidden', backgroundColor: t.card, alignItems: 'center', justifyContent: 'center' },
  thumbSmall: { width: 40, height: 40, borderRadius: 10 },
});
