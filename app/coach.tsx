import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  ActivityIndicator, Alert, FlatList, Platform, StyleSheet, Text,
  TextInput, TouchableOpacity, View,
} from 'react-native';
import { SafeAreaView, useSafeAreaInsets } from 'react-native-safe-area-context';
import { useRouter } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { DarkBackground } from '../components/DarkBackground';
import { useTheme, AppTheme } from '../components/ThemeContext';
import { Spot } from '../components/art/Spot';
import { GlyphIcon } from '../components/art/GlyphIcon';
import { TIERS } from '../components/art/glyphs';
import { useOpenPlan } from '../components/plans/useOpenPlan';
import { useAuth } from '../lib/auth';
import { coach, CoachMessage } from '../lib/api';
import { KeyboardAvoider } from '../components/KeyboardAvoider';

/**
 * Coach chat: ask about habits, sleep, food, fitness or a goal, get answers that use
 * the user's own data, and turn a useful answer into a plan (or add it to the running
 * one) with one tap — no copying from ChatGPT. Server: routes/coach.ts.
 */

const COACH_COLOR = TIERS.gold;
const GENERAL_STARTERS = ['Why am I always tired?', 'Help me sleep earlier', 'Make me a morning routine', 'How do I quit smoking?'];
const PLAN_STARTERS = ['Is my plan working?', 'What else should I eat for this?', "I've been slipping, help"];

type Pending = { id: string; role: 'user'; text: string; failed?: boolean };
type Row = CoachMessage | Pending;

export default function CoachScreen() {
  const router = useRouter();
  const { theme } = useTheme();
  const { token } = useAuth();
  const plan = useOpenPlan();
  const insets = useSafeAreaInsets();

  const [messages, setMessages] = useState<Row[] | null>(null);
  const [remaining, setRemaining] = useState<number | null>(null);
  const [text, setText] = useState('');
  const [sending, setSending] = useState(false);
  const list = useRef<FlatList<Row>>(null);

  const load = useCallback(async () => {
    if (!token) return;
    try {
      const r = await coach.messages(token);
      setMessages(r.messages);
      setRemaining(r.remaining);
    } catch {
      setMessages([]);
    }
  }, [token]);
  useEffect(() => { load(); }, [load]);

  async function send(raw: string, retryId?: string) {
    const body = raw.trim();
    if (!token || !body || sending) return;
    const pending: Pending = { id: retryId ?? `p-${Date.now()}`, role: 'user', text: body };
    setMessages(m => [...(m ?? []).filter(x => x.id !== pending.id), pending]);
    setText('');
    setSending(true);
    try {
      const r = await coach.send(token, body);
      setMessages(m => [...(m ?? []).filter(x => x.id !== pending.id), ...r.messages]);
      setRemaining(r.remaining);
    } catch (e: any) {
      setMessages(m => (m ?? []).map(x => (x.id === pending.id ? { ...pending, failed: true } : x)));
      if (e?.status === 429) Alert.alert('Daily limit reached', e.message);
    } finally {
      setSending(false);
    }
  }

  function clear() {
    Alert.alert('Clear the chat?', 'Your coach starts fresh. Your habits and plan are not affected.', [
      { text: 'Cancel', style: 'cancel' },
      { text: 'Clear', style: 'destructive', onPress: async () => {
        if (!token) return;
        try { await coach.clear(token); setMessages([]); } catch (e: any) { Alert.alert("Couldn't clear", e?.message ?? 'Try again.'); }
      } },
    ]);
  }

  function onOffer(m: CoachMessage) {
    if (m.offer === 'make_plan') {
      router.push({ pathname: '/plan/new', params: { goal: m.plan_goal ?? '', advice: m.text, from: 'coach' } } as any);
    } else if (m.offer === 'add_to_plan' && plan) {
      router.push({ pathname: '/plan/[id]', params: { id: plan.id, importText: m.text } } as any);
    }
  }

  const rows = [...(messages ?? [])].reverse(); // inverted list: newest at the bottom
  const starters = plan ? [...PLAN_STARTERS, ...GENERAL_STARTERS.slice(0, 1)] : GENERAL_STARTERS;

  return (
    <DarkBackground>
      <SafeAreaView style={{ flex: 1 }} edges={['top', 'bottom']}>
        <View style={[st.topBar, { borderBottomColor: theme.border }]}>
          <TouchableOpacity onPress={() => router.back()} hitSlop={12}>
            <Ionicons name="chevron-back" size={24} color={theme.text} />
          </TouchableOpacity>
          <View style={{ alignItems: 'center' }}>
            <Text style={[st.topTitle, { color: theme.text }]}>COACH</Text>
            {plan && <Text style={[st.topSub, { color: theme.textTertiary }]}>knows your {plan.title}</Text>}
          </View>
          <TouchableOpacity onPress={clear} hitSlop={12} disabled={!messages?.length}>
            <Ionicons name="trash-outline" size={20} color={messages?.length ? theme.textSecondary : 'transparent'} />
          </TouchableOpacity>
        </View>

        <KeyboardAvoider style={{ flex: 1 }} bottomInset={insets.bottom}>
          {messages === null ? (
            <View style={st.center}><ActivityIndicator color={theme.textSecondary} /></View>
          ) : messages.length === 0 ? (
            <View style={st.empty}>
              <Spot glyph="whistle" color={COACH_COLOR} size={104} />
              <Text style={[st.emptyTitle, { color: theme.text }]}>Ask your coach</Text>
              <Text style={[st.emptyBody, { color: theme.textSecondary }]}>
                Habits, sleep, food, fitness, or a goal you keep failing at. I can see your habits{plan ? ' and your plan' : ''}, so the answers are about you — and good ones become a plan in one tap.
              </Text>
              <View style={st.starters}>
                {starters.map(s => (
                  <TouchableOpacity key={s} onPress={() => send(s)} style={[st.starter, { borderColor: theme.border }]}>
                    <Text style={[st.starterText, { color: theme.text }]}>{s}</Text>
                  </TouchableOpacity>
                ))}
              </View>
              <Text style={[st.note, { color: theme.textTertiary }]}>Not medical advice. For medicines and diagnoses, see a doctor.</Text>
            </View>
          ) : (
            <FlatList
              ref={list}
              inverted
              data={rows}
              keyExtractor={m => m.id}
              contentContainerStyle={st.thread}
              keyboardShouldPersistTaps="handled"
              ListHeaderComponent={sending ? <Typing theme={theme} /> : null}
              renderItem={({ item }) => (
                <Bubble theme={theme} m={item} hasPlan={!!plan} onOffer={onOffer}
                  onRetry={'failed' in item && item.failed ? () => send(item.text, item.id) : undefined} />
              )}
            />
          )}

          <View style={[st.composer, { borderTopColor: theme.border }]}>
            {remaining != null && remaining <= 5 && (
              <Text style={[st.note, { color: theme.textTertiary, marginBottom: 6 }]}>
                {remaining === 0 ? "You've used today's messages." : `${remaining} message${remaining === 1 ? '' : 's'} left today`}
              </Text>
            )}
            <View style={[st.inputRow, { borderColor: theme.border, backgroundColor: theme.surface }]}>
              <TextInput
                style={[st.input, { color: theme.text }]}
                value={text}
                onChangeText={setText}
                placeholder={plan ? `Ask about your ${plan.title.toLowerCase()} or anything else…` : 'Ask your coach…'}
                placeholderTextColor={theme.textTertiary}
                multiline
                maxLength={1000}
              />
              <TouchableOpacity onPress={() => send(text)} disabled={!text.trim() || sending || remaining === 0} hitSlop={8}>
                <Ionicons name="arrow-up-circle" size={32} color={text.trim() && !sending && remaining !== 0 ? COACH_COLOR : theme.textTertiary} />
              </TouchableOpacity>
            </View>
          </View>
        </KeyboardAvoider>
      </SafeAreaView>
    </DarkBackground>
  );
}

function Bubble({ theme, m, hasPlan, onOffer, onRetry }: {
  theme: AppTheme; m: Row; hasPlan: boolean; onOffer: (m: CoachMessage) => void; onRetry?: () => void;
}) {
  if (m.role === 'user') {
    return (
      <View style={{ alignItems: 'flex-end' }}>
        <View style={[st.bubble, st.mine, { backgroundColor: theme.accentSoft, opacity: 'failed' in m && m.failed ? 0.6 : 1 }]}>
          <Text style={[st.text, { color: theme.text }]}>{m.text}</Text>
        </View>
        {onRetry && (
          <TouchableOpacity onPress={onRetry} style={st.retry}>
            <Ionicons name="refresh" size={13} color={theme.danger} />
            <Text style={[st.note, { color: theme.danger }]}>Not sent — tap to retry</Text>
          </TouchableOpacity>
        )}
      </View>
    );
  }
  const c = m as CoachMessage;
  const offerLabel = c.offer === 'make_plan' ? 'Make this a plan' : c.offer === 'add_to_plan' && hasPlan ? 'Add to my plan' : null;
  return (
    <View style={st.coachRow}>
      <View style={[st.avatar, { backgroundColor: '#0E0D0B' }]}>
        <GlyphIcon name="whistle" color={COACH_COLOR} size={18} />
      </View>
      <View style={{ flex: 1, alignItems: 'flex-start', gap: 6 }}>
        <View style={[st.bubble, st.theirs, { backgroundColor: theme.card, borderColor: c.flagged ? theme.warning : theme.border }]}>
          <Text style={[st.text, { color: theme.text }]}>{c.text}</Text>
        </View>
        {offerLabel && (
          <TouchableOpacity onPress={() => onOffer(c)} style={[st.offer, { backgroundColor: theme.inverse }]} activeOpacity={0.85}>
            <Ionicons name={c.offer === 'make_plan' ? 'sparkles' : 'add-circle'} size={14} color={theme.inverseText} />
            <Text style={[st.offerText, { color: theme.inverseText }]}>{offerLabel}</Text>
          </TouchableOpacity>
        )}
      </View>
    </View>
  );
}

function Typing({ theme }: { theme: AppTheme }) {
  return (
    <View style={st.coachRow}>
      <View style={[st.avatar, { backgroundColor: '#0E0D0B' }]}>
        <GlyphIcon name="whistle" color={COACH_COLOR} size={18} />
      </View>
      <View style={[st.bubble, st.theirs, { backgroundColor: theme.card, borderColor: theme.border }]}>
        <ActivityIndicator size="small" color={theme.textSecondary} />
      </View>
    </View>
  );
}

const st = StyleSheet.create({
  topBar: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: 16, paddingVertical: 12, borderBottomWidth: 1 },
  topTitle: { fontFamily: 'Inter_900Black', fontSize: 13, letterSpacing: 3 },
  topSub: { fontFamily: 'Inter_500Medium', fontSize: 11, marginTop: 2 },
  center: { flex: 1, alignItems: 'center', justifyContent: 'center' },
  empty: { flex: 1, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 28, gap: 10 },
  emptyTitle: { fontFamily: 'BricolageGrotesque_800ExtraBold', fontSize: 26, marginTop: 8 },
  emptyBody: { fontFamily: 'Inter_500Medium', fontSize: 14, lineHeight: 20, textAlign: 'center' },
  starters: { flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'center', gap: 8, marginTop: 10 },
  starter: { borderWidth: 1, borderRadius: 999, paddingHorizontal: 14, paddingVertical: 9 },
  starterText: { fontFamily: 'Inter_600SemiBold', fontSize: 13 },
  note: { fontFamily: 'Inter_500Medium', fontSize: 11, textAlign: 'center' },
  thread: { padding: 14, gap: 12 },
  coachRow: { flexDirection: 'row', gap: 8, alignItems: 'flex-start', paddingRight: 30 },
  avatar: { width: 30, height: 30, borderRadius: 15, alignItems: 'center', justifyContent: 'center', marginTop: 2 },
  bubble: { borderRadius: 18, paddingHorizontal: 14, paddingVertical: 10, maxWidth: '100%' },
  mine: { borderTopRightRadius: 4, marginLeft: 50 },
  theirs: { borderTopLeftRadius: 4, borderWidth: 1 },
  text: { fontFamily: 'Inter_500Medium', fontSize: 15, lineHeight: 21 },
  offer: { flexDirection: 'row', alignItems: 'center', gap: 6, borderRadius: 999, paddingHorizontal: 14, paddingVertical: 8 },
  offerText: { fontFamily: 'Inter_800ExtraBold', fontSize: 12 },
  retry: { flexDirection: 'row', alignItems: 'center', gap: 4, marginTop: 4 },
  composer: { borderTopWidth: 1, paddingHorizontal: 12, paddingTop: 10, paddingBottom: 10 },
  inputRow: { flexDirection: 'row', alignItems: 'flex-end', gap: 8, borderWidth: 1, borderRadius: 22, paddingLeft: 14, paddingRight: 6, paddingVertical: 6 },
  input: { flex: 1, fontFamily: 'Inter_500Medium', fontSize: 15, maxHeight: 120, paddingVertical: 6 },
});
