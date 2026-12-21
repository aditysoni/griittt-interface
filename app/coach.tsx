import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  ActivityIndicator, Alert, FlatList, Modal, ScrollView, StyleSheet, Text,
  TextInput, TouchableOpacity, View,
} from 'react-native';
import { SafeAreaView, useSafeAreaInsets } from 'react-native-safe-area-context';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { DarkBackground } from '../components/DarkBackground';
import { useTheme, AppTheme } from '../components/ThemeContext';
import { Spot } from '../components/art/Spot';
import { GlyphIcon } from '../components/art/GlyphIcon';
import { TIERS } from '../components/art/glyphs';
import { useOpenPlan } from '../components/plans/useOpenPlan';
import { useAuth } from '../lib/auth';
import { coach, CoachMessage, CoachThread } from '../lib/api';
import { KeyboardAvoider } from '../components/KeyboardAvoider';
import { track } from '../lib/analytics';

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
  // Open a specific chat (e.g. from a link); otherwise start on a new one.
  const params = useLocalSearchParams<{ threadId?: string }>();

  const [threadId, setThreadId] = useState<string | null>(params.threadId ? String(params.threadId) : null);
  const [title, setTitle] = useState<string | null>(null);
  const [threads, setThreads] = useState<CoachThread[] | null>(null);
  const [showChats, setShowChats] = useState(false);
  const [messages, setMessages] = useState<Row[] | null>(threadId ? null : []);
  const [remaining, setRemaining] = useState<number | null>(null);
  const [text, setText] = useState('');
  const [sending, setSending] = useState(false);
  const list = useRef<FlatList<Row>>(null);

  const loadThreads = useCallback(async () => {
    if (!token) return;
    try {
      const r = await coach.threads(token);
      setThreads(r.threads);
      setRemaining(r.remaining);
    } catch { setThreads(t => t ?? []); }
  }, [token]);
  useEffect(() => { loadThreads(); }, [loadThreads]);

  async function openThread(id: string) {
    if (!token) return;
    setShowChats(false);
    setThreadId(id);
    setMessages(null);
    try {
      const r = await coach.messages(token, id);
      setTitle(r.thread.title);
      setMessages(r.messages);
      setRemaining(r.remaining);
    } catch (e: any) {
      Alert.alert("Couldn't open that chat", e?.message ?? 'Try again.');
      newChat();
    }
  }
  useEffect(() => { if (params.threadId) openThread(String(params.threadId)); }, []); // eslint-disable-line react-hooks/exhaustive-deps

  function newChat() {
    setShowChats(false);
    setThreadId(null);
    setTitle(null);
    setMessages([]);
    setText('');
  }

  async function send(raw: string, retryId?: string) {
    const body = raw.trim();
    if (!token || !body || sending) return;
    const pending: Pending = { id: retryId ?? `p-${Date.now()}`, role: 'user', text: body };
    setMessages(m => [...(m ?? []).filter(x => x.id !== pending.id), pending]);
    setText('');
    setSending(true);
    try {
      const r = await coach.send(token, body, threadId);
      track('coach_message_sent', { new_chat: !threadId, has_plan: !!plan });
      if (!threadId) track('coach_chat_created');
      // The first message of a new chat creates it; from here on we're in that chat.
      setThreadId(r.thread.id);
      setTitle(r.thread.title);
      setMessages(m => [...(m ?? []).filter(x => x.id !== pending.id), ...r.messages]);
      setRemaining(r.remaining);
      loadThreads();
    } catch (e: any) {
      setMessages(m => (m ?? []).map(x => (x.id === pending.id ? { ...pending, failed: true } : x)));
      if (e?.status === 429) Alert.alert('Daily limit reached', e.message);
    } finally {
      setSending(false);
    }
  }

  function chatMenu(t: CoachThread) {
    Alert.alert(t.title, undefined, [
      { text: 'Rename', onPress: () => setRenaming(t) },
      { text: 'Delete', style: 'destructive', onPress: () => Alert.alert('Delete this chat?', 'Its messages are removed. Your habits and plan are not affected.', [
        { text: 'Cancel', style: 'cancel' },
        { text: 'Delete', style: 'destructive', onPress: async () => {
          if (!token) return;
          try {
            await coach.remove(token, t.id);
            if (t.id === threadId) newChat();
            loadThreads();
          } catch (e: any) { Alert.alert("Couldn't delete", e?.message ?? 'Try again.'); }
        } },
      ]) },
      { text: 'Cancel', style: 'cancel' },
    ]);
  }
  const [renaming, setRenaming] = useState<CoachThread | null>(null);
  async function saveRename(name: string) {
    const t = renaming;
    setRenaming(null);
    if (!token || !t || !name.trim()) return;
    try {
      await coach.rename(token, t.id, name.trim());
      if (t.id === threadId) setTitle(name.trim());
      loadThreads();
    } catch (e: any) { Alert.alert("Couldn't rename", e?.message ?? 'Try again.'); }
  }

  function onOffer(m: CoachMessage) {
    track('coach_offer_tapped', { offer: m.offer });
    if (m.offer === 'make_plan') {
      router.push({ pathname: '/plan/new', params: { goal: m.plan_goal ?? '', advice: m.text, from: 'coach' } } as any);
    } else if (m.offer === 'add_to_plan' && plan) {
      router.push({ pathname: '/plan/[id]', params: { id: plan.id, importText: m.text } } as any);
    }
  }

  const rows = [...(messages ?? [])].reverse(); // inverted list: newest at the bottom
  const starters = plan ? [...PLAN_STARTERS, ...GENERAL_STARTERS.slice(0, 1)] : GENERAL_STARTERS;
  const recent = (threads ?? []).slice(0, 3);

  return (
    <DarkBackground>
      <SafeAreaView style={{ flex: 1 }} edges={['top', 'bottom']}>
        <View style={[st.topBar, { borderBottomColor: theme.border }]}>
          <TouchableOpacity onPress={() => router.back()} hitSlop={12}>
            <Ionicons name="chevron-back" size={24} color={theme.text} />
          </TouchableOpacity>
          <TouchableOpacity style={st.titleBox} onPress={() => setShowChats(true)} activeOpacity={0.7}>
            <Text style={[st.topTitle, { color: theme.text }]} numberOfLines={1}>{title ?? 'NEW CHAT'}</Text>
            <Text style={[st.topSub, { color: theme.textTertiary }]} numberOfLines={1}>
              {plan ? `Coach · knows your ${plan.title}` : 'Coach'} ▾
            </Text>
          </TouchableOpacity>
          <View style={{ flexDirection: 'row', gap: 16 }}>
            <TouchableOpacity onPress={() => setShowChats(true)} hitSlop={10} accessibilityLabel="Your chats">
              <Ionicons name="chatbubbles-outline" size={21} color={theme.text} />
            </TouchableOpacity>
            <TouchableOpacity onPress={newChat} hitSlop={10} accessibilityLabel="New chat" disabled={!threadId}>
              <Ionicons name="create-outline" size={21} color={threadId ? theme.text : theme.textTertiary} />
            </TouchableOpacity>
          </View>
        </View>

        <KeyboardAvoider style={{ flex: 1 }} bottomInset={insets.bottom}>
          {messages === null ? (
            <View style={st.center}><ActivityIndicator color={theme.textSecondary} /></View>
          ) : messages.length === 0 ? (
            <ScrollView contentContainerStyle={st.empty} keyboardShouldPersistTaps="handled">
              <Spot glyph="whistle" color={COACH_COLOR} size={96} />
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
              {!!recent.length && (
                <View style={st.recent}>
                  <View style={st.recentHead}>
                    <Text style={[st.eyebrow, { color: theme.textSecondary }]}>CONTINUE A CHAT</Text>
                    {(threads?.length ?? 0) > 3 && (
                      <TouchableOpacity onPress={() => setShowChats(true)}><Text style={[st.link, { color: theme.text }]}>See all</Text></TouchableOpacity>
                    )}
                  </View>
                  {recent.map(t => (
                    <ThreadRow key={t.id} theme={theme} t={t} onPress={() => openThread(t.id)} onLongPress={() => chatMenu(t)} />
                  ))}
                </View>
              )}
              <Text style={[st.note, { color: theme.textTertiary }]}>Not medical advice. For medicines and diagnoses, see a doctor.</Text>
            </ScrollView>
          ) : (
            <FlatList
              ref={list}
              inverted
              data={rows}
              keyExtractor={m => m.id}
              contentContainerStyle={st.thread}
              keyboardShouldPersistTaps="handled"
              ListHeaderComponent={sending ? <Typing theme={theme} /> : undefined}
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
                placeholder={threadId ? 'Reply…' : plan ? `Ask about your ${plan.title.toLowerCase()} or anything else…` : 'Ask your coach…'}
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

        {showChats && (
          <ChatsSheet theme={theme} threads={threads} current={threadId} onClose={() => setShowChats(false)}
            onNew={newChat} onOpen={openThread} onMenu={chatMenu} />
        )}
        {renaming && <RenameSheet theme={theme} initial={renaming.title} onCancel={() => setRenaming(null)} onSave={saveRename} />}
      </SafeAreaView>
    </DarkBackground>
  );
}

/** "2h", "Yesterday", "3 Oct" — like a messages list. */
function when(iso: string) {
  const d = new Date(iso);
  const mins = (Date.now() - d.getTime()) / 60000;
  if (mins < 1) return 'now';
  if (mins < 60) return `${Math.floor(mins)}m`;
  if (mins < 60 * 24) return `${Math.floor(mins / 60)}h`;
  if (mins < 60 * 48) return 'Yesterday';
  return d.toLocaleDateString(undefined, { day: 'numeric', month: 'short' });
}

function ThreadRow({ theme, t, active, onPress, onLongPress }: {
  theme: AppTheme; t: CoachThread; active?: boolean; onPress: () => void; onLongPress: () => void;
}) {
  return (
    <TouchableOpacity onPress={onPress} onLongPress={onLongPress} delayLongPress={300}
      style={[st.threadRow, { borderColor: active ? COACH_COLOR : theme.border, backgroundColor: theme.card }]}>
      <View style={{ flex: 1, gap: 2 }}>
        <Text style={[st.threadTitle, { color: theme.text }]} numberOfLines={1}>{t.title}</Text>
        {!!t.preview && <Text style={[st.threadPreview, { color: theme.textSecondary }]} numberOfLines={1}>{t.preview}</Text>}
      </View>
      <Text style={[st.threadWhen, { color: theme.textTertiary }]}>{when(t.updated_at)}</Text>
    </TouchableOpacity>
  );
}

function ChatsSheet({ theme, threads, current, onClose, onNew, onOpen, onMenu }: {
  theme: AppTheme; threads: CoachThread[] | null; current: string | null; onClose: () => void;
  onNew: () => void; onOpen: (id: string) => void; onMenu: (t: CoachThread) => void;
}) {
  return (
    <Modal visible animationType="slide" presentationStyle="pageSheet" onRequestClose={onClose}>
      <View style={{ flex: 1, backgroundColor: theme.bg }}>
        <View style={[st.topBar, { borderBottomColor: theme.border }]}>
          <View style={{ width: 24 }} />
          <Text style={[st.topTitle, { color: theme.text }]}>YOUR CHATS</Text>
          <TouchableOpacity onPress={onClose} hitSlop={12}><Ionicons name="close" size={22} color={theme.text} /></TouchableOpacity>
        </View>
        <ScrollView contentContainerStyle={{ padding: 16, gap: 8 }}>
          <TouchableOpacity onPress={onNew} style={[st.newBtn, { backgroundColor: theme.inverse }]}>
            <Ionicons name="add" size={18} color={theme.inverseText} />
            <Text style={[st.newText, { color: theme.inverseText }]}>NEW CHAT</Text>
          </TouchableOpacity>
          {threads === null && <ActivityIndicator color={theme.textSecondary} style={{ marginTop: 20 }} />}
          {threads?.length === 0 && (
            <Text style={[st.note, { color: theme.textSecondary, marginTop: 20 }]}>No chats yet. Start one — one topic per chat works best.</Text>
          )}
          {threads?.map(t => (
            <ThreadRow key={t.id} theme={theme} t={t} active={t.id === current} onPress={() => onOpen(t.id)} onLongPress={() => onMenu(t)} />
          ))}
          {!!threads?.length && <Text style={[st.note, { color: theme.textTertiary, marginTop: 8 }]}>Long-press a chat to rename or delete it.</Text>}
        </ScrollView>
      </View>
    </Modal>
  );
}

function RenameSheet({ theme, initial, onCancel, onSave }: { theme: AppTheme; initial: string; onCancel: () => void; onSave: (s: string) => void }) {
  const [name, setName] = useState(initial);
  return (
    <Modal visible transparent animationType="fade" onRequestClose={onCancel}>
      <View style={st.dim}>
        <View style={[st.renameBox, { backgroundColor: theme.card, borderColor: theme.border }]}>
          <Text style={[st.eyebrow, { color: theme.textSecondary }]}>RENAME CHAT</Text>
          <TextInput value={name} onChangeText={setName} autoFocus maxLength={40}
            style={[st.renameInput, { color: theme.text, borderColor: theme.border }]} onSubmitEditing={() => onSave(name)} />
          <View style={{ flexDirection: 'row', justifyContent: 'flex-end', gap: 20 }}>
            <TouchableOpacity onPress={onCancel}><Text style={[st.link, { color: theme.textSecondary }]}>Cancel</Text></TouchableOpacity>
            <TouchableOpacity onPress={() => onSave(name)} disabled={!name.trim()}><Text style={[st.link, { color: theme.text }]}>Save</Text></TouchableOpacity>
          </View>
        </View>
      </View>
    </Modal>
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
  empty: { flexGrow: 1, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 24, paddingVertical: 24, gap: 10 },
  titleBox: { flex: 1, alignItems: 'center', marginHorizontal: 12 },
  eyebrow: { fontFamily: 'Inter_900Black', fontSize: 10, letterSpacing: 2 },
  link: { fontFamily: 'Inter_700Bold', fontSize: 13 },
  recent: { alignSelf: 'stretch', gap: 8, marginTop: 14 },
  recentHead: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  threadRow: { flexDirection: 'row', alignItems: 'center', gap: 10, borderWidth: 1, borderRadius: 14, padding: 12 },
  threadTitle: { fontFamily: 'Inter_800ExtraBold', fontSize: 14 },
  threadPreview: { fontFamily: 'Inter_500Medium', fontSize: 12.5 },
  threadWhen: { fontFamily: 'Inter_600SemiBold', fontSize: 11 },
  newBtn: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 6, borderRadius: 14, paddingVertical: 13, marginBottom: 6 },
  newText: { fontFamily: 'Inter_900Black', fontSize: 12, letterSpacing: 2.5 },
  dim: { flex: 1, backgroundColor: 'rgba(0,0,0,0.5)', justifyContent: 'center', padding: 28 },
  renameBox: { borderWidth: 1, borderRadius: 18, padding: 18, gap: 14 },
  renameInput: { borderWidth: 1, borderRadius: 12, paddingHorizontal: 12, paddingVertical: 10, fontFamily: 'Inter_600SemiBold', fontSize: 16 },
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
