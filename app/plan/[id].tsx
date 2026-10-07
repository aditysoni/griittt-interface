import React, { useCallback, useEffect, useState } from 'react';
import {
  ActivityIndicator, Alert, Modal, Platform, RefreshControl, ScrollView,
  StyleSheet, Switch, Text, TextInput, TouchableOpacity, View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import Svg, { Circle } from 'react-native-svg';
import { DarkBackground } from '../../components/DarkBackground';
import { useTheme, AppTheme } from '../../components/ThemeContext';
import { Spot } from '../../components/art/Spot';
import { artFor } from '../../components/plans/planArt';
import { useAuth } from '../../lib/auth';
import { habits, PlanActionKind, PlanActionRow, PlanDetail, plans, today } from '../../lib/api';
import { planEvents } from '../../lib/planEvents';
import { setPlanHabitsMixed, usePlanHabitsMixed } from '../../lib/planPrefs';
import { ImportSheet } from '../../components/plans/ImportSheet';
import { track } from '../../lib/analytics';
import { celebrateWin } from '../../lib/review';
import { KeyboardAvoider } from '../../components/KeyboardAvoider';

/**
 * A running plan: how much of it was actually followed, today's actions, what
 * unlocks next, and everything editable. Spec: docs/plans-spec.md §6.5.
 */

const DAY_NAMES = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];
const pct = (r: number | null | undefined) => (r == null ? null : Math.round(r * 100));

export default function PlanScreen() {
  const { id, importText } = useLocalSearchParams<{ id: string; importText?: string }>();
  const router = useRouter();
  const { theme } = useTheme();
  const { token } = useAuth();
  const mixed = usePlanHabitsMixed();

  const [plan, setPlan] = useState<PlanDetail | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [refreshing, setRefreshing] = useState(false);
  const [editing, setEditing] = useState<PlanActionRow | null>(null);
  const [adding, setAdding] = useState(false);
  // "Add to my plan" from the coach chat arrives with the advice to import.
  const [importing, setImporting] = useState(!!importText);
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    if (!token || !id) return;
    try { setPlan(await plans.get(token, String(id))); setError(null); }
    catch (e: any) { setError(e?.message ?? "Couldn't load the plan"); }
  }, [token, id]);
  useEffect(() => { load(); }, [load]);

  /** Apply a server response and tell home to refresh. */
  const apply = (p: PlanDetail) => { setPlan(p); planEvents.emit(); };
  const run = async (fn: () => Promise<PlanDetail>) => {
    if (busy) return;
    setBusy(true);
    try { apply(await fn()); }
    catch (e: any) { Alert.alert('Something went wrong', e?.message ?? 'Try again.'); }
    finally { setBusy(false); }
  };

  if (!plan) {
    return (
      <DarkBackground>
        <SafeAreaView style={[st.center, { flex: 1 }]}>
          {error
            ? <><Text style={[st.body2, { color: theme.text }]}>{error}</Text>
                <TouchableOpacity onPress={load}><Text style={[st.link, { color: theme.text, marginTop: 12 }]}>Try again</Text></TouchableOpacity></>
            : <ActivityIndicator color={theme.textSecondary} />}
        </SafeAreaView>
      </DarkBackground>
    );
  }

  const art = artFor(plan.goal_family);
  const open = plan.status === 'active' || plan.status === 'paused';
  const live = plan.actions.filter(a => a.kind !== 'once' && !a.locked);
  const locked = plan.actions.filter(a => a.kind !== 'once' && a.locked);
  const once = plan.actions.filter(a => a.kind === 'once');
  const week = Math.ceil(plan.day / 7);
  const all = pct(plan.adherence.all.rate);
  const last7 = pct(plan.adherence.last7.rate);
  const nextLevelNames = plan.levelUp.eligible
    ? locked.filter(a => a.level === (plan.levelUp as any).nextLevel).map(a => a.name)
    : [];

  async function toggleToday(a: PlanActionRow) {
    if (!token || !a.task_id || !a.dueToday || plan!.status !== 'active') return;
    try {
      if (a.doneToday || a.slippedToday) await habits.uncomplete(token, a.name, today());
      else await habits.complete(token, a.name, a.task_id, undefined, undefined, today());
      await load();
      planEvents.emit();
    } catch (e: any) { Alert.alert("Couldn't log it", e?.message ?? 'Try again.'); }
  }

  function menu() {
    const buttons: any[] = [];
    if (plan!.status === 'active') buttons.push({ text: 'Pause plan', onPress: () => { track('plan_paused', { day: plan!.day }); run(() => plans.setStatus(token!, plan!.id, 'paused')); } });
    if (plan!.status === 'paused') buttons.push({ text: 'Resume plan', onPress: () => run(() => plans.setStatus(token!, plan!.id, 'active')) });
    if (open) buttons.push({
      text: 'End plan', style: 'destructive',
      onPress: () => Alert.alert('End this plan?', 'Its habits leave your home screen. Your progress stays in your history.', [
        { text: 'Keep going', style: 'cancel' },
        { text: 'End plan', style: 'destructive', onPress: () => run(async () => {
          track('plan_ended', { day: plan!.day, followed_pct: plan!.adherence.all.rate == null ? null : Math.round(plan!.adherence.all.rate * 100) });
          const p = await plans.setStatus(token!, plan!.id, 'ended'); router.back(); return p;
        }) },
      ]),
    });
    buttons.push({ text: 'Close', style: 'cancel' });
    Alert.alert(plan!.title, plan!.status === 'paused' ? 'Paused days don\'t count against you.' : undefined, buttons);
  }

  return (
    <DarkBackground>
      <SafeAreaView style={{ flex: 1 }} edges={['top']}>
        <View style={[st.topBar, { borderBottomColor: theme.border }]}>
          <TouchableOpacity onPress={() => router.back()} hitSlop={12}>
            <Ionicons name="chevron-back" size={24} color={theme.text} />
          </TouchableOpacity>
          <Text style={[st.topTitle, { color: theme.text }]}>PLAN</Text>
          <TouchableOpacity onPress={menu} hitSlop={12} disabled={!open}>
            <Ionicons name="ellipsis-horizontal" size={22} color={open ? theme.text : 'transparent'} />
          </TouchableOpacity>
        </View>

        <ScrollView
          contentContainerStyle={st.body}
          refreshControl={<RefreshControl refreshing={refreshing} onRefresh={async () => { setRefreshing(true); await load(); setRefreshing(false); }} tintColor={theme.text} />}
        >
          {/* Header */}
          <View style={st.head}>
            <Spot glyph={art.glyph} color={art.color} size={78} />
            <View style={{ flex: 1 }}>
              <Text style={[st.eyebrow, { color: art.color }]}>
                {plan.status === 'paused' ? 'PAUSED' : plan.status === 'active' ? `DAY ${plan.day} OF ${plan.duration_days}` : plan.status.toUpperCase()} · LEVEL {plan.level}
              </Text>
              <Text style={[st.h1, { color: theme.text }]}>{plan.title}</Text>
              <Text style={[st.small, { color: theme.textSecondary }]} numberOfLines={2}>{plan.goal_text}</Text>
            </View>
          </View>

          {/* Did I follow it? — kept apart from "is it working?", which waits for check-ins */}
          <View style={[st.card, { backgroundColor: theme.card, borderColor: theme.border }]}>
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 16 }}>
              <Ring pct={all ?? 0} color={art.color} track={theme.border} label={all == null ? '—' : `${all}%`} />
              <View style={{ flex: 1, gap: 4 }}>
                <Text style={[st.eyebrow, { color: theme.textSecondary }]}>FOLLOWED</Text>
                <Text style={[st.body2, { color: theme.text }]}>
                  {all == null ? 'Your score starts once you log today.' : `${plan.adherence.all.followed} of ${plan.adherence.all.due} times so far`}
                </Text>
                {last7 != null && <Text style={[st.small, { color: theme.textSecondary }]}>Last 7 days: {last7}%</Text>}
              </View>
            </View>
            <Bars series={plan.series} color={art.color} track={theme.surfaceStrong} />
          </View>

          <TouchableOpacity onPress={() => router.push('/coach' as any)} style={[st.askCoach, { borderColor: theme.border, backgroundColor: theme.card }]}>
            <Ionicons name="chatbubbles-outline" size={18} color={theme.text} />
            <View style={{ flex: 1 }}>
              <Text style={[st.body2, { color: theme.text, fontFamily: 'Inter_700Bold' }]}>Worried, stuck, or have a question?</Text>
              <Text style={[st.small, { color: theme.textSecondary }]}>Ask your coach. It knows this plan and how you've been doing.</Text>
            </View>
            <Ionicons name="chevron-forward" size={16} color={theme.textTertiary} />
          </TouchableOpacity>

          {/* Levels */}
          {open && <LevelCard theme={theme} plan={plan} names={nextLevelNames} busy={busy}
            onUnlock={() => run(async () => {
              const p = await plans.levelUp(token!, plan.id);
              track('plan_level_up', { level: p.level, family: p.goal_family });
              celebrateWin('plan_level_up');
              return p;
            })} />}

          {/* Today */}
          <Section theme={theme} title="TODAY" note={plan.status === 'paused' ? 'Paused — nothing is due.' : 'Tap the circle to log. Tap a name to edit.'}>
            {live.map(a => (
              <ActionRow key={a.id} theme={theme} a={a} color={art.color} onToggle={() => toggleToday(a)} onEdit={() => setEditing(a)} />
            ))}
            {open && (
              <View style={{ flexDirection: 'row', gap: 8 }}>
                <TouchableOpacity onPress={() => setAdding(true)} style={[st.addBtn, { borderColor: theme.border, flex: 1 }]}>
                  <Ionicons name="add" size={18} color={theme.text} />
                  <Text style={[st.link, { color: theme.text }]}>Add an action</Text>
                </TouchableOpacity>
                <TouchableOpacity onPress={() => setImporting(true)} style={[st.addBtn, { borderColor: theme.border, flex: 1 }]}>
                  <Ionicons name="clipboard-outline" size={17} color={theme.text} />
                  <Text style={[st.link, { color: theme.text }]}>Import from ChatGPT</Text>
                </TouchableOpacity>
              </View>
            )}
          </Section>

          {!!locked.length && (
            <Section theme={theme} title="UNLOCKS LATER">
              {locked.map(a => (
                <TouchableOpacity key={a.id} onPress={() => setEditing(a)} style={[st.lockedRow, { borderColor: theme.border }]}>
                  <Ionicons name="lock-closed" size={14} color={theme.textTertiary} />
                  <Text style={[st.body2, { color: theme.textSecondary, flex: 1 }]}>{a.name}</Text>
                  <Text style={[st.levelTag, { color: theme.textTertiary }]}>LEVEL {a.level}</Text>
                </TouchableOpacity>
              ))}
            </Section>
          )}

          {!!once.length && (
            <Section theme={theme} title="DO ONCE">
              {once.map(a => (
                <TouchableOpacity key={a.id} style={st.onceRow} disabled={!open}
                  onPress={() => run(() => plans.stepDone(token!, plan.id, a.id, !a.done_at))}>
                  <Ionicons name={a.done_at ? 'checkbox' : 'square-outline'} size={20} color={a.done_at ? art.color : theme.textSecondary} />
                  <View style={{ flex: 1 }}>
                    <Text style={[st.body2, { color: theme.text, textDecorationLine: a.done_at ? 'line-through' : 'none' }]}>{a.name}</Text>
                    <Text style={[st.small, { color: theme.textSecondary }]}>{a.why}</Text>
                  </View>
                </TouchableOpacity>
              ))}
            </Section>
          )}

          <Section theme={theme} title="WHAT TO EXPECT">
            {plan.timeline.map((t, i) => {
              const here = week >= Math.max(t.fromWeek, 1) && week <= t.toWeek;
              return (
                <View key={i} style={[st.timeRow, here && { borderLeftColor: art.color }]}>
                  <Text style={[st.weeks, { color: here ? art.color : theme.textTertiary }]}>
                    WEEKS {Math.max(t.fromWeek, 1)}–{t.toWeek}{here ? ' · YOU ARE HERE' : ''}
                  </Text>
                  <Text style={[st.body2, { color: here ? theme.text : theme.textSecondary }]}>{t.text}</Text>
                </View>
              );
            })}
          </Section>

          <Section theme={theme} title="CHECK-INS" note="Results are judged here, with photos, not in the mirror every morning.">
            {plan.checkpoints.map(c => (
              <View key={c.day} style={st.cpRow}>
                <Ionicons name={c.done_at ? 'checkmark-circle' : 'ellipse-outline'} size={18} color={c.done_at ? art.color : theme.textTertiary} />
                <Text style={[st.body2, { color: theme.text, flex: 1 }]}>Day {c.day}{c.day === 0 ? ' · starting photos' : ''}</Text>
                <Text style={[st.small, { color: theme.textSecondary }]}>{c.done_at ? 'Done' : c.due_on}</Text>
              </View>
            ))}
            <Text style={[st.small, { color: theme.textTertiary }]}>Guided photo check-ins arrive in the next update.</Text>
          </Section>

          <Section theme={theme} title="SEE A DOCTOR IF">
            {plan.red_flags.map((r, i) => (
              <View key={i} style={st.onceRow}>
                <Ionicons name="alert-circle-outline" size={16} color={theme.danger} />
                <Text style={[st.body2, { color: theme.textSecondary, flex: 1 }]}>{r}</Text>
              </View>
            ))}
          </Section>

          <Section theme={theme} title="ON YOUR HOME SCREEN">
            <View style={[st.prefRow, { borderColor: theme.border }]}>
              <View style={{ flex: 1 }}>
                <Text style={[st.body2, { color: theme.text }]}>Mix with my habits</Text>
                <Text style={[st.small, { color: theme.textSecondary }]}>
                  {mixed ? 'Plan actions sit in your main list, with a plan tag.' : 'Plan actions have their own section, apart from your habits.'}
                </Text>
              </View>
              <Switch value={mixed} onValueChange={setPlanHabitsMixed} />
            </View>
          </Section>

          <Text style={[st.disclaimer, { color: theme.textTertiary }]}>
            Not medical advice. Grittt helps you follow a routine; a doctor diagnoses and treats.
          </Text>
        </ScrollView>

        {editing && (
          <EditSheet theme={theme} a={editing} open={open} onClose={() => setEditing(null)}
            onSave={patch => { setEditing(null); run(() => plans.editAction(token!, plan.id, { id: editing.id, ...patch })); }}
            onRemove={() => {
              const a = editing;
              setEditing(null);
              Alert.alert(`Remove "${a.name}"?`, 'It leaves your home screen. Days you already logged still count.', [
                { text: 'Keep', style: 'cancel' },
                { text: 'Remove', style: 'destructive', onPress: () => run(() => plans.removeAction(token!, plan.id, a.id)) },
              ]);
            }} />
        )}
        {importing && (
          <ImportSheet theme={theme} plan={plan} initialText={importText ? String(importText) : undefined} onClose={() => setImporting(false)}
            onDone={p => { setImporting(false); apply(p); }} />
        )}
        {adding && (
          <AddSheet theme={theme} onClose={() => setAdding(false)}
            onAdd={async input => {
              try {
                apply(await plans.addAction(token!, plan.id, input));
                track('plan_action_added', { kind: input.kind, when: input.when });
                setAdding(false);
              } catch (e: any) {
                if (e?.status === 409 && input.when === 'now' && e?.response?.full === 'now') {
                  Alert.alert('This level is full', `${e.message}`, [
                    { text: 'Cancel', style: 'cancel' },
                    { text: 'Add for later', onPress: async () => {
                      try { apply(await plans.addAction(token!, plan.id, { ...input, when: 'later' })); setAdding(false); }
                      catch (err: any) { Alert.alert("Couldn't add it", err?.message ?? 'Try again.'); }
                    } },
                  ]);
                } else Alert.alert("Couldn't add it", e?.message ?? 'Try again.');
              }
            }} />
        )}
      </SafeAreaView>
    </DarkBackground>
  );
}

// ── pieces ───────────────────────────────────────────────────────────────────

function LevelCard({ theme, plan, names, busy, onUnlock }: {
  theme: AppTheme; plan: PlanDetail; names: string[]; busy: boolean; onUnlock: () => void;
}) {
  const lu = plan.levelUp;
  if (!lu.eligible && (lu.reason === 'max_level' || lu.reason === 'no_actions' || lu.reason === 'not_active')) return null;
  const next = plan.level + 1;
  if (lu.eligible) {
    return (
      <View style={[st.card, { backgroundColor: theme.accentSoft, borderColor: theme.accent }]}>
        <Text style={[st.eyebrow, { color: theme.text }]}>LEVEL {next} UNLOCKED</Text>
        <Text style={[st.h2, { color: theme.text }]}>Two strong weeks. Ready for more?</Text>
        <Text style={[st.body2, { color: theme.textSecondary }]}>Adds: {names.join(', ')}</Text>
        <TouchableOpacity onPress={onUnlock} disabled={busy} style={[st.primary, { backgroundColor: theme.inverse }]}>
          <Text style={[st.primaryText, { color: theme.inverseText }]}>{busy ? 'ADDING…' : `START LEVEL ${next}`}</Text>
        </TouchableOpacity>
        <Text style={[st.small, { color: theme.textSecondary, textAlign: 'center' }]}>Not ready? It stays here until you are.</Text>
      </View>
    );
  }
  return (
    <View style={[st.card, { backgroundColor: theme.card, borderColor: theme.border }]}>
      <Text style={[st.eyebrow, { color: theme.textSecondary }]}>LEVEL {next}</Text>
      <Text style={[st.body2, { color: theme.text }]}>
        {lu.reason === 'too_soon'
          ? `Unlocks in ${lu.daysLeft} day${lu.daysLeft === 1 ? '' : 's'} if you keep following at 80% or more.`
          : `Follow at least 80% for two weeks to unlock it${lu.rate != null ? ` — you're at ${pct(lu.rate)}%` : ''}.`}
      </Text>
    </View>
  );
}

function ActionRow({ theme, a, color, onToggle, onEdit }: {
  theme: AppTheme; a: PlanActionRow; color: string; onToggle: () => void; onEdit: () => void;
}) {
  const icon = a.slippedToday ? 'close-circle' : a.doneToday ? 'checkmark-circle' : a.dueToday ? 'ellipse-outline' : 'remove-circle-outline';
  const tint = a.slippedToday ? theme.danger : a.doneToday ? color : theme.textTertiary;
  return (
    <View style={[st.actionRow, { borderColor: theme.border, backgroundColor: theme.card }]}>
      <TouchableOpacity onPress={onToggle} hitSlop={8} disabled={!a.dueToday}>
        <Ionicons name={icon as any} size={28} color={tint} />
      </TouchableOpacity>
      <TouchableOpacity onPress={onEdit} style={{ flex: 1 }}>
        <Text style={[st.kind, { color: a.kind === 'avoid' ? theme.danger : theme.textTertiary }]}>
          {a.kind === 'avoid' ? 'AVOID' : a.kind === 'weekly' ? `WEEKLY · ${(a.days ?? []).map(d => DAY_NAMES[d]).join(' ')}` : 'DAILY'}
          {!a.dueToday && a.kind === 'weekly' ? ' · NOT TODAY' : ''}
        </Text>
        <Text style={[st.actionName, { color: theme.text }]}>{a.name}</Text>
        {!!a.when_text && <Text style={[st.small, { color: theme.textSecondary }]}>{a.when_text}</Text>}
      </TouchableOpacity>
    </View>
  );
}

function EditSheet({ theme, a, open, onClose, onSave, onRemove }: {
  theme: AppTheme; a: PlanActionRow; open: boolean; onClose: () => void;
  onSave: (p: { name: string; whenText: string | null; why: string; tiny: string | null; days?: number[] }) => void;
  onRemove: () => void;
}) {
  const [name, setName] = useState(a.name);
  const [when, setWhen] = useState(a.when_text ?? '');
  const [why, setWhy] = useState(a.why);
  const [tiny, setTiny] = useState(a.tiny ?? '');
  const [days, setDays] = useState<number[]>(a.days ?? []);
  return (
    <Sheet theme={theme} title="EDIT ACTION" onClose={onClose}>
      <Field theme={theme} label="Action" value={name} onChange={setName} />
      {a.kind !== 'avoid' && a.kind !== 'once' && <Field theme={theme} label="When in your day" value={when} onChange={setWhen} />}
      {a.kind === 'weekly' && <DayPicker theme={theme} days={days} setDays={setDays} />}
      <Field theme={theme} label="Why it helps" value={why} onChange={setWhy} multiline />
      {a.kind !== 'once' && <Field theme={theme} label="Bad-day version" value={tiny} onChange={setTiny} placeholder="A 1-minute fallback" />}
      {open && (
        <TouchableOpacity disabled={!name.trim() || !why.trim() || (a.kind === 'weekly' && !days.length)}
          onPress={() => onSave({ name: name.trim(), whenText: when.trim() || null, why: why.trim(), tiny: tiny.trim() || null, ...(a.kind === 'weekly' ? { days } : {}) })}
          style={[st.primary, { backgroundColor: theme.inverse }]}>
          <Text style={[st.primaryText, { color: theme.inverseText }]}>SAVE</Text>
        </TouchableOpacity>
      )}
      {open && (
        <TouchableOpacity onPress={onRemove} style={{ alignItems: 'center', paddingVertical: 14 }}>
          <Text style={[st.link, { color: theme.danger }]}>Remove from plan</Text>
        </TouchableOpacity>
      )}
    </Sheet>
  );
}

function AddSheet({ theme, onClose, onAdd }: {
  theme: AppTheme; onClose: () => void;
  onAdd: (a: { kind: PlanActionKind; name: string; whenText: string | null; tiny: string | null; days: number[] | null; why: string | null; when: 'now' | 'later' }) => void;
}) {
  const [kind, setKind] = useState<PlanActionKind>('daily');
  const [name, setName] = useState('');
  const [when, setWhen] = useState('');
  const [why, setWhy] = useState('');
  const [days, setDays] = useState<number[]>([]);
  const [start, setStart] = useState<'now' | 'later'>('now');
  const valid = name.trim() && (kind !== 'weekly' || days.length);
  return (
    <Sheet theme={theme} title="ADD AN ACTION" onClose={onClose}>
      <Segment theme={theme} options={[['daily', 'Daily'], ['weekly', 'Weekly'], ['avoid', 'Avoid'], ['once', 'Once']]} value={kind} onChange={v => setKind(v as PlanActionKind)} />
      <Field theme={theme} label={kind === 'avoid' ? 'What to avoid' : 'Action'} value={name} onChange={setName}
        placeholder={kind === 'avoid' ? 'e.g. No hot showers' : kind === 'once' ? 'e.g. Book a dermatologist visit' : 'e.g. Scalp massage, 5 min'} />
      {(kind === 'daily' || kind === 'weekly') && <Field theme={theme} label="When in your day" value={when} onChange={setWhen} placeholder="e.g. after brushing teeth" />}
      {kind === 'weekly' && <DayPicker theme={theme} days={days} setDays={setDays} />}
      <Field theme={theme} label="Why (optional)" value={why} onChange={setWhy} placeholder="What it helps with" />
      {kind !== 'once' && (
        <>
          <Text style={[st.fieldLabel, { color: theme.textSecondary }]}>START</Text>
          <Segment theme={theme} options={[['now', 'Now'], ['later', 'With the next level']]} value={start} onChange={v => setStart(v as 'now' | 'later')} />
        </>
      )}
      <TouchableOpacity disabled={!valid}
        onPress={() => onAdd({ kind, name: name.trim(), whenText: when.trim() || null, why: why.trim() || null, tiny: null, days: kind === 'weekly' ? days : null, when: kind === 'once' ? 'now' : start })}
        style={[st.primary, { backgroundColor: theme.inverse, opacity: valid ? 1 : 0.5 }]}>
        <Text style={[st.primaryText, { color: theme.inverseText }]}>ADD</Text>
      </TouchableOpacity>
    </Sheet>
  );
}

function Sheet({ theme, title, onClose, children }: { theme: AppTheme; title: string; onClose: () => void; children: React.ReactNode }) {
  return (
    <Modal visible animationType="slide" presentationStyle="pageSheet" onRequestClose={onClose}>
      <View style={{ flex: 1, backgroundColor: theme.bg }}>
        <View style={[st.topBar, { borderBottomColor: theme.border }]}>
          <View style={{ width: 24 }} />
          <Text style={[st.topTitle, { color: theme.text }]}>{title}</Text>
          <TouchableOpacity onPress={onClose} hitSlop={12}><Ionicons name="close" size={22} color={theme.text} /></TouchableOpacity>
        </View>
        <KeyboardAvoider style={{ flex: 1 }}>
          <ScrollView contentContainerStyle={[st.body, { gap: 14 }]} keyboardShouldPersistTaps="handled">{children}</ScrollView>
        </KeyboardAvoider>
      </View>
    </Modal>
  );
}

function Field({ theme, label, value, onChange, placeholder, multiline }: {
  theme: AppTheme; label: string; value: string; onChange: (s: string) => void; placeholder?: string; multiline?: boolean;
}) {
  return (
    <View style={{ gap: 6 }}>
      <Text style={[st.fieldLabel, { color: theme.textSecondary }]}>{label.toUpperCase()}</Text>
      <TextInput value={value} onChangeText={onChange} placeholder={placeholder} placeholderTextColor={theme.textTertiary}
        multiline={multiline} maxLength={multiline ? 200 : 80}
        style={[st.input, { color: theme.text, borderColor: theme.border, backgroundColor: theme.surface }]} />
    </View>
  );
}

function DayPicker({ theme, days, setDays }: { theme: AppTheme; days: number[]; setDays: (d: number[]) => void }) {
  return (
    <View style={{ gap: 6 }}>
      <Text style={[st.fieldLabel, { color: theme.textSecondary }]}>DAYS</Text>
      <View style={{ flexDirection: 'row', gap: 6 }}>
        {DAY_NAMES.map((d, i) => {
          const on = days.includes(i);
          return (
            <TouchableOpacity key={d} onPress={() => setDays(on ? days.filter(x => x !== i) : [...days, i].sort())}
              style={[st.dayChip, { borderColor: on ? theme.text : theme.border, backgroundColor: on ? theme.text : 'transparent' }]}>
              <Text style={[st.dayText, { color: on ? theme.bg : theme.textSecondary }]}>{d[0]}</Text>
            </TouchableOpacity>
          );
        })}
      </View>
    </View>
  );
}

function Segment({ theme, options, value, onChange }: { theme: AppTheme; options: [string, string][]; value: string; onChange: (v: string) => void }) {
  return (
    <View style={[st.segment, { backgroundColor: theme.surface }]}>
      {options.map(([v, label]) => (
        <TouchableOpacity key={v} onPress={() => onChange(v)} style={[st.segBtn, value === v && { backgroundColor: theme.card }]}>
          <Text style={[st.segText, { color: value === v ? theme.text : theme.textSecondary }]}>{label}</Text>
        </TouchableOpacity>
      ))}
    </View>
  );
}

function Section({ theme, title, note, children }: { theme: AppTheme; title: string; note?: string; children: React.ReactNode }) {
  return (
    <View style={st.section}>
      <Text style={[st.eyebrow, { color: theme.textSecondary }]}>{title}</Text>
      {!!note && <Text style={[st.small, { color: theme.textTertiary }]}>{note}</Text>}
      <View style={{ gap: 8, marginTop: 4 }}>{children}</View>
    </View>
  );
}

function Ring({ pct: p, color, track, label }: { pct: number; color: string; track: string; label: string }) {
  const r = 30, c = 2 * Math.PI * r;
  return (
    <View style={{ width: 76, height: 76, alignItems: 'center', justifyContent: 'center' }}>
      <Svg width={76} height={76} viewBox="0 0 76 76" style={{ position: 'absolute' }}>
        <Circle cx="38" cy="38" r={r} stroke={track} strokeWidth={7} fill="none" />
        <Circle cx="38" cy="38" r={r} stroke={color} strokeWidth={7} fill="none" strokeLinecap="round"
          strokeDasharray={`${(c * p) / 100} ${c}`} transform="rotate(-90 38 38)" />
      </Svg>
      <Text style={{ fontFamily: 'SpaceGrotesk_700Bold', fontSize: 18, color }}>{label}</Text>
    </View>
  );
}

/** Last 30 days, one bar per day: height = share of that day's actions followed. */
function Bars({ series, color, track }: { series: { date: string; rate: number | null }[]; color: string; track: string }) {
  if (series.length < 2) return null;
  return (
    <View style={st.bars}>
      {series.map(d => (
        <View key={d.date} style={[st.bar, { backgroundColor: track }]}>
          {d.rate != null && <View style={{ height: `${Math.max(d.rate * 100, 6)}%`, backgroundColor: color, borderRadius: 2 }} />}
        </View>
      ))}
    </View>
  );
}

const st = StyleSheet.create({
  topBar: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: 16, paddingVertical: 14, borderBottomWidth: 1 },
  topTitle: { fontFamily: 'Inter_900Black', fontSize: 13, letterSpacing: 3 },
  body: { padding: 20, paddingBottom: 48, gap: 14 },
  center: { alignItems: 'center', justifyContent: 'center' },
  head: { flexDirection: 'row', gap: 14, alignItems: 'center' },
  h1: { fontFamily: 'BricolageGrotesque_800ExtraBold', fontSize: 26, marginTop: 2 },
  h2: { fontFamily: 'BricolageGrotesque_800ExtraBold', fontSize: 19 },
  eyebrow: { fontFamily: 'Inter_900Black', fontSize: 10, letterSpacing: 2.2 },
  body2: { fontFamily: 'Inter_500Medium', fontSize: 14, lineHeight: 20 },
  small: { fontFamily: 'Inter_500Medium', fontSize: 12, lineHeight: 17 },
  link: { fontFamily: 'Inter_700Bold', fontSize: 14 },
  card: { borderWidth: 1, borderRadius: 18, padding: 14, gap: 8 },
  bars: { flexDirection: 'row', alignItems: 'flex-end', gap: 2, height: 36, marginTop: 10 },
  bar: { flex: 1, height: '100%', borderRadius: 2, justifyContent: 'flex-end', overflow: 'hidden' },
  section: { marginTop: 8, gap: 2 },
  actionRow: { flexDirection: 'row', alignItems: 'center', gap: 12, borderWidth: 1, borderRadius: 14, padding: 12 },
  kind: { fontFamily: 'Inter_900Black', fontSize: 9, letterSpacing: 1.8 },
  actionName: { fontFamily: 'Inter_800ExtraBold', fontSize: 15, marginTop: 2 },
  addBtn: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 6, borderWidth: 1, borderStyle: 'dashed', borderRadius: 14, paddingVertical: 12 },
  lockedRow: { flexDirection: 'row', alignItems: 'center', gap: 10, borderWidth: 1, borderStyle: 'dashed', borderRadius: 12, paddingHorizontal: 12, paddingVertical: 10 },
  levelTag: { fontFamily: 'Inter_900Black', fontSize: 9, letterSpacing: 1.5 },
  onceRow: { flexDirection: 'row', gap: 10, alignItems: 'flex-start' },
  timeRow: { gap: 2, paddingLeft: 10, borderLeftWidth: 3, borderLeftColor: 'transparent' },
  weeks: { fontFamily: 'Inter_900Black', fontSize: 10, letterSpacing: 1.8 },
  cpRow: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  askCoach: { flexDirection: 'row', alignItems: 'center', gap: 12, borderWidth: 1, borderRadius: 16, padding: 14 },
  prefRow: { flexDirection: 'row', alignItems: 'center', gap: 12, borderWidth: 1, borderRadius: 14, padding: 12 },
  disclaimer: { fontFamily: 'Inter_500Medium', fontSize: 11, textAlign: 'center', marginTop: 10 },
  primary: { borderRadius: 14, paddingVertical: 14, alignItems: 'center', marginTop: 6 },
  primaryText: { fontFamily: 'Inter_900Black', fontSize: 12, letterSpacing: 2.5 },
  fieldLabel: { fontFamily: 'Inter_900Black', fontSize: 10, letterSpacing: 2 },
  input: { borderWidth: 1, borderRadius: 12, paddingHorizontal: 12, paddingVertical: 10, fontFamily: 'Inter_500Medium', fontSize: 15 },
  dayChip: { width: 38, height: 38, borderRadius: 19, borderWidth: 1, alignItems: 'center', justifyContent: 'center' },
  dayText: { fontFamily: 'Inter_800ExtraBold', fontSize: 13 },
  segment: { flexDirection: 'row', borderRadius: 12, padding: 4, gap: 4 },
  segBtn: { flex: 1, paddingVertical: 9, borderRadius: 9, alignItems: 'center' },
  segText: { fontFamily: 'Inter_700Bold', fontSize: 13 },
});
