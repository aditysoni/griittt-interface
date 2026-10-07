import React, { useEffect, useState } from 'react';
import {
  ActivityIndicator, Alert, Modal, Platform, ScrollView,
  StyleSheet, Text, TextInput, TouchableOpacity, View,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import type { AppTheme } from '../ThemeContext';
import { PlanDetail, PlanDraftAction, plans } from '../../lib/api';
import { useAuth } from '../../lib/auth';
import { track } from '../../lib/analytics';
import { KeyboardAvoider } from '../KeyboardAvoider';

type Suggestion = PlanDraftAction & { duplicateOf: string | null };
type Pick = { on: boolean; when: 'now' | 'later' };

const DAY_NAMES = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];
const LEVEL_CAP = 3;

/**
 * Bring advice from ChatGPT or Gemini into a running plan: paste → we read it
 * against the plan → pick what to add, now or later. Nothing changes until "Add".
 */
export function ImportSheet({ theme, plan, onClose, onDone, initialText }: {
  theme: AppTheme; plan: PlanDetail; onClose: () => void; onDone: (p: PlanDetail) => void;
  /** Pre-filled advice (e.g. from the coach chat); read immediately. */
  initialText?: string;
}) {
  const { token } = useAuth();
  const [text, setText] = useState(initialText ?? '');
  const [stage, setStage] = useState<'paste' | 'reading' | 'pick'>('paste');
  const [suggestions, setSuggestions] = useState<Suggestion[]>([]);
  const [dropped, setDropped] = useState<{ item: string; reason: string }[]>([]);
  const [picks, setPicks] = useState<Pick[]>([]);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (initialText?.trim()) read();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  async function read() {
    if (!token) return;
    if (text.trim().length < 20) { Alert.alert('Paste a bit more', 'Paste the full answer you got, not just a line.'); return; }
    setStage('reading');
    try {
      const r = await plans.importAdvice(token, plan.id, text.trim());
      // Fill "now" with whatever room the current level has; the rest default to later.
      let room = LEVEL_CAP - plan.actions.filter(a => a.kind !== 'once' && !a.locked && a.level === plan.level).length;
      setPicks(r.suggestions.map(s => {
        const on = !s.duplicateOf;
        const now = on && s.kind !== 'once' && room > 0;
        if (now) room--;
        return { on, when: now || s.kind === 'once' ? 'now' : 'later' };
      }));
      setSuggestions(r.suggestions);
      setDropped(r.dropped);
      setStage('pick');
    } catch (e: any) {
      setStage('paste');
      Alert.alert("Couldn't read that", e?.message ?? 'Try again.');
    }
  }

  async function add() {
    if (!token || saving) return;
    const chosen = suggestions.map((s, i) => ({ s, p: picks[i] })).filter(x => x.p.on);
    if (!chosen.length) { onClose(); return; }
    setSaving(true);
    try {
      const r = await plans.applyImport(token, plan.id, chosen.map(({ s, p }) => ({
        kind: s.kind, name: s.name, whenText: s.whenText, why: s.why, tiny: s.tiny, days: s.days, when: p.when,
      })));
      onDone(r.plan);
      track('plan_advice_imported', { added: r.placed.length, skipped: r.skipped.length, from_coach: !!initialText });
      const now = r.placed.filter(x => x.now).length;
      const later = r.placed.filter(x => !x.now && x.level > plan.level).length;
      const steps = r.placed.length - now - later; // one-time steps
      const lines = [
        now ? `${now} added to today` : null,
        later ? `${later} saved for a later level` : null,
        steps ? `${steps} one-time step${steps === 1 ? '' : 's'} added` : null,
        r.skipped.length ? `No room for: ${r.skipped.join(', ')}` : null,
      ].filter(Boolean);
      Alert.alert('Added to your plan', lines.join('\n') || 'Done.');
    } catch (e: any) {
      setSaving(false);
      Alert.alert("Couldn't add them", e?.message ?? 'Try again.');
    }
  }

  const set = (i: number, patch: Partial<Pick>) => setPicks(ps => ps.map((p, j) => (j === i ? { ...p, ...patch } : p)));
  const count = picks.filter(p => p.on).length;

  return (
    <Modal visible animationType="slide" presentationStyle="pageSheet" onRequestClose={onClose}>
      <View style={{ flex: 1, backgroundColor: theme.bg }}>
        <View style={[st.topBar, { borderBottomColor: theme.border }]}>
          <View style={{ width: 24 }} />
          <Text style={[st.topTitle, { color: theme.text }]}>IMPORT ADVICE</Text>
          <TouchableOpacity onPress={onClose} hitSlop={12}><Ionicons name="close" size={22} color={theme.text} /></TouchableOpacity>
        </View>
        <KeyboardAvoider style={{ flex: 1 }}>
          {stage === 'paste' && (
            <ScrollView contentContainerStyle={st.body} keyboardShouldPersistTaps="handled">
              <Text style={[st.h2, { color: theme.text }]}>Paste what ChatGPT or Gemini told you</Text>
              <Text style={[st.sub, { color: theme.textSecondary }]}>
                We'll pick out new, doable actions for your {plan.title}, skip what you already do, and leave out anything unsafe.
              </Text>
              <TextInput
                style={[st.input, { color: theme.text, borderColor: theme.border, backgroundColor: theme.surface }]}
                value={text} onChangeText={setText} multiline textAlignVertical="top" maxLength={8000}
                placeholder="Long-press here and tap Paste" placeholderTextColor={theme.textTertiary}
              />
              <TouchableOpacity onPress={read} style={[st.primary, { backgroundColor: theme.inverse }]}>
                <Text style={[st.primaryText, { color: theme.inverseText }]}>READ IT</Text>
              </TouchableOpacity>
            </ScrollView>
          )}
          {stage === 'reading' && (
            <View style={st.center}>
              <ActivityIndicator color={theme.textSecondary} />
              <Text style={[st.sub, { color: theme.textSecondary, marginTop: 12 }]}>Finding what's new and doable…</Text>
            </View>
          )}
          {stage === 'pick' && (
            <ScrollView contentContainerStyle={st.body}>
              <Text style={[st.h2, { color: theme.text }]}>
                {suggestions.length ? 'Pick what to add' : 'Nothing new to add'}
              </Text>
              {!suggestions.length && (
                <Text style={[st.sub, { color: theme.textSecondary }]}>That advice is already covered by your plan, or none of it was doable as a daily action.</Text>
              )}
              {suggestions.map((s, i) => (
                <View key={i} style={[st.row, { borderColor: picks[i].on ? theme.text : theme.border, backgroundColor: theme.card }]}>
                  <TouchableOpacity onPress={() => set(i, { on: !picks[i].on })} hitSlop={8}>
                    <Ionicons name={picks[i].on ? 'checkbox' : 'square-outline'} size={22} color={picks[i].on ? theme.text : theme.textTertiary} />
                  </TouchableOpacity>
                  <View style={{ flex: 1, gap: 2 }}>
                    <Text style={[st.kind, { color: s.kind === 'avoid' ? theme.danger : theme.textTertiary }]}>
                      {s.kind === 'avoid' ? 'AVOID' : s.kind === 'once' ? 'ONCE' : s.kind === 'weekly' ? `WEEKLY · ${(s.days ?? []).map(d => DAY_NAMES[d]).join(' ')}` : 'DAILY'}
                      {s.duplicateOf ? ' · ALREADY IN YOUR PLAN' : ''}
                    </Text>
                    <Text style={[st.name, { color: theme.text }]}>{s.name}</Text>
                    {!!s.whenText && s.kind !== 'avoid' && <Text style={[st.small, { color: theme.textSecondary }]}>{s.whenText}</Text>}
                    <Text style={[st.small, { color: theme.textSecondary }]}>{s.why}</Text>
                    {picks[i].on && s.kind !== 'once' && (
                      <View style={st.whenRow}>
                        {(['now', 'later'] as const).map(w => (
                          <TouchableOpacity key={w} onPress={() => set(i, { when: w })}
                            style={[st.whenChip, { borderColor: picks[i].when === w ? theme.text : theme.border, backgroundColor: picks[i].when === w ? theme.text : 'transparent' }]}>
                            <Text style={[st.whenText, { color: picks[i].when === w ? theme.bg : theme.textSecondary }]}>
                              {w === 'now' ? 'START NOW' : 'NEXT LEVEL'}
                            </Text>
                          </TouchableOpacity>
                        ))}
                      </View>
                    )}
                  </View>
                </View>
              ))}
              {!!dropped.length && (
                <View style={{ gap: 6, marginTop: 6 }}>
                  <Text style={[st.eyebrow, { color: theme.textSecondary }]}>WE LEFT OUT</Text>
                  {dropped.map((d, i) => (
                    <Text key={i} style={[st.small, { color: theme.textSecondary }]}>
                      <Text style={{ color: theme.text, fontFamily: 'Inter_700Bold' }}>{d.item}</Text> — {d.reason}
                    </Text>
                  ))}
                </View>
              )}
              <Text style={[st.small, { color: theme.textTertiary, marginTop: 6 }]}>
                Each level holds 3 actions. If "start now" is full, we'll put it in the next level instead.
              </Text>
              <TouchableOpacity onPress={add} disabled={saving} style={[st.primary, { backgroundColor: theme.inverse, opacity: saving ? 0.6 : 1 }]}>
                <Text style={[st.primaryText, { color: theme.inverseText }]}>
                  {saving ? 'ADDING…' : count ? `ADD ${count} TO MY PLAN` : 'DONE'}
                </Text>
              </TouchableOpacity>
            </ScrollView>
          )}
        </KeyboardAvoider>
      </View>
    </Modal>
  );
}

const st = StyleSheet.create({
  topBar: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: 16, paddingVertical: 14, borderBottomWidth: 1 },
  topTitle: { fontFamily: 'Inter_900Black', fontSize: 13, letterSpacing: 3 },
  body: { padding: 20, paddingBottom: 48, gap: 12 },
  center: { flex: 1, alignItems: 'center', justifyContent: 'center' },
  h2: { fontFamily: 'BricolageGrotesque_800ExtraBold', fontSize: 22 },
  sub: { fontFamily: 'Inter_500Medium', fontSize: 14, lineHeight: 20 },
  eyebrow: { fontFamily: 'Inter_900Black', fontSize: 10, letterSpacing: 2 },
  input: { borderWidth: 1, borderRadius: 14, padding: 14, minHeight: 220, fontFamily: 'Inter_500Medium', fontSize: 14 },
  row: { flexDirection: 'row', gap: 12, borderWidth: 1, borderRadius: 14, padding: 12 },
  kind: { fontFamily: 'Inter_900Black', fontSize: 9, letterSpacing: 1.8 },
  name: { fontFamily: 'Inter_800ExtraBold', fontSize: 15 },
  small: { fontFamily: 'Inter_500Medium', fontSize: 12, lineHeight: 17 },
  whenRow: { flexDirection: 'row', gap: 6, marginTop: 6 },
  whenChip: { borderWidth: 1, borderRadius: 999, paddingHorizontal: 10, paddingVertical: 5 },
  whenText: { fontFamily: 'Inter_900Black', fontSize: 9, letterSpacing: 1.5 },
  primary: { borderRadius: 14, paddingVertical: 15, alignItems: 'center', marginTop: 8 },
  primaryText: { fontFamily: 'Inter_900Black', fontSize: 12, letterSpacing: 2.5 },
});
