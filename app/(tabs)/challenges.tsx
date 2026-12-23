import React, { useCallback, useEffect, useState } from 'react';
import {
  Alert,
  Dimensions,
  Modal,
  Platform,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useRouter } from 'expo-router';
import { DarkBackground } from '../../components/DarkBackground';
import { Ionicons } from '@expo/vector-icons';
import { useAuth } from '../../lib/auth';
import { challenges, Challenge, DurationStats, tasks } from '../../lib/api';
import { ChallengeJourney } from '../../components/ChallengeJourney';
import { LoadingScreen } from '../../components/LoadingScreen';
import { ErrorState } from '../../components/ErrorState';
import { ChallengeCover, motifFor } from '../../components/ChallengeCover';
import { Medal } from '../../components/art/Medal';
import { tierForDays, useShareCard } from '../../components/ShareCard';
import { BuddyStrip } from '../../components/challenges/BuddyStrip';
import { inviteFriend } from '../../lib/invites';

const PLAY_URL = 'https://play.google.com/store/apps/details?id=com.grittt.app';
import { useTheme, AppTheme } from '../../components/ThemeContext';
import { KeyboardAvoider } from '../../components/KeyboardAvoider';

// ── Theme rows ────────────────────────────────────────────────────────────────
// Each row aggregates several legacy domain keys so existing challenge data
// still slots in correctly while the UI exposes only 4 clean themes.

type ThemeKey = 'physical' | 'health' | 'career' | 'lifestyle';

const THEME_ROWS: {
  key: ThemeKey;
  label: string;
  dot: string;
  matches: string[]; // domain keys that belong in this row
}[] = [
  {
    key: 'physical',
    label: 'PHYSICAL ACTIVITY',
    dot: '#34C759',
    matches: ['physical', 'fitness', 'strength', 'exercise', 'sports'],
  },
  {
    key: 'health',
    label: 'HEALTH',
    dot: '#F59E0B',
    matches: ['health', 'food', 'nutrition', 'sleep', 'mental'],
  },
  {
    key: 'career',
    label: 'CAREER',
    dot: '#06B6D4',
    matches: ['career', 'productivity', 'learning', 'work', 'finance'],
  },
  {
    key: 'lifestyle',
    label: 'LIFESTYLE',
    dot: '#8B5CF6',
    matches: ['lifestyle', 'discipline', 'control', 'social', 'creativity'],
  },
];

function themeForDomain(domain: string): typeof THEME_ROWS[number] {
  return THEME_ROWS.find(t => t.matches.includes(domain)) ?? THEME_ROWS[3];
}

const DURATION_OPTIONS = [7, 14, 21, 30, 60, 90];

type ShareFn = ReturnType<typeof useShareCard>['share'];

// The poster is the share; the text is only what goes out on builds that
// can't capture an image yet (see shareView).
function shareChallenge(share: ShareFn, c: Challenge, token?: string | null) {
  const t = themeForDomain(c.domain);
  // In it together? Offer the invite link (joins them to this challenge as your buddy)
  // alongside the poster.
  if (token && c.joined && c.status === 'active') {
    Alert.alert('Share this challenge', undefined, [
      { text: 'Invite a friend to join', onPress: () => { inviteFriend(token, c).catch(e => Alert.alert("Couldn't create the invite", e?.message ?? 'Try again.')); } },
      { text: 'Share as an image', onPress: () => { sharePoster(share, c, t); } },
      { text: 'Cancel', style: 'cancel' },
    ]);
    return;
  }
  return sharePoster(share, c, t);
}

function sharePoster(share: ShareFn, c: Challenge, t: ReturnType<typeof themeForDomain>) {
  if (c.status === 'completed') {
    return share(
      { variant: 'completed', title: c.title, color: t.dot, durationDays: c.durationDays,
        bigNumber: c.durationDays, glyph: motifFor(c.title, t.key), tier: tierForDays(c.durationDays) },
      { message: `🏅 ${c.title.toUpperCase()} — ${c.durationDays} DAYS DONE.\n\nEvery day, start to finish. Join me on Grittt! 🔥\n${PLAY_URL}`, title: c.title },
    );
  }
  const bullets = (c.benefits ?? []).slice(0, 3).map(b => `• ${b}`).join('\n');
  return share(
    { variant: 'challenge', title: c.title, color: t.dot, themeKey: t.key,
      durationDays: c.durationDays, habitCategory: c.habitCategory },
    { message: `💪 ${c.title.toUpperCase()} — ${c.durationDays}-DAY CHALLENGE\n\n${bullets}\n\nJoin me on Grittt! 🔥\n${PLAY_URL}`, title: c.title },
  );
}

// Instructions come from the backend (preset-seeded or stored on the challenge);
// fall back to the description, then a generic line. Benefits are read straight
// off `c.benefits` (the server fills these in for presets and custom challenges).
function instructionsFor(c: Challenge): string {
  return (
    c.instructions?.trim() ||
    c.description?.trim() ||
    `Complete this every day for ${c.durationDays} days. Mark it done on your habits page.`
  );
}

const SCREEN_W = Dimensions.get('window').width;
const CARD_W        = Math.min(280, SCREEN_W - 60);   // explore — horizontal cards (a touch wider for benefits)
const ACTIVE_CARD_W = Math.min(340, SCREEN_W - 48);   // active — horizontal hero cards

// ── Progress analysis ─────────────────────────────────────────────────────────
// Derived from daysDone vs days elapsed since startedAt — no extra API needed.

type Trend = { label: string; color: string; icon: 'trending-up' | 'remove' | 'trending-down' };

function daysSince(startedAt: string | null): number {
  if (!startedAt) return 0;
  const start = new Date(startedAt);
  const now   = new Date();
  return Math.max(0, Math.floor((now.getTime() - start.getTime()) / 86400000) + 1);
}

function trendFor(c: Challenge): Trend {
  const elapsed = daysSince(c.startedAt);
  if (elapsed < 2) return { label: 'JUST STARTED', color: '#06B6D4', icon: 'remove' };
  const delta = c.daysDone - elapsed;
  if (delta >= 2)  return { label: 'GETTING BETTER',  color: '#34C759', icon: 'trending-up' };
  if (delta >= 0)  return { label: 'ON TRACK',        color: '#F59E0B', icon: 'remove' };
  if (delta <= -3) return { label: 'FALLING BEHIND',  color: '#EF4444', icon: 'trending-down' };
  return            { label: 'SLIPPING',           color: '#F59E0B', icon: 'trending-down' };
}

// Classifies a challenge as a build (do this) or control (don't do this) habit.
// Used when mirroring a joined challenge into the user's habit list.
function inferHabitCategory(c: Challenge): 'build' | 'control' {
  if (c.domain === 'control') return 'control';
  const t = c.title.toLowerCase().trim();
  if (t.startsWith('no ') || t.startsWith("don't ") || t.startsWith('avoid ') || t.startsWith('quit ')) {
    return 'control';
  }
  return 'build';
}

export default function ChallengesScreen() {
  const { token } = useAuth();
  const { theme } = useTheme();
  const router    = useRouter();
  const shareCard = useShareCard();

  const [list, setList]           = useState<Challenge[]>([]);
  const [loading, setLoading]       = useState(true);
  const [loadError, setLoadError]   = useState(false);
  const [refreshing, setRefreshing] = useState(false);

  // Detail modal
  const [detail, setDetail]         = useState<Challenge | null>(null);

  const [showCreate, setShowCreate] = useState(false);
  const [formTitle, setFormTitle]   = useState('');
  const [formDesc, setFormDesc]     = useState('');
  const [formTheme, setFormTheme]   = useState<ThemeKey>('physical');
  const [formDays, setFormDays]     = useState(30);
  const [creating, setCreating]     = useState(false);

  async function load() {
    if (!token) return;
    try {
      setList(await challenges.list(token));
      setLoadError(false);
    } catch {
      setLoadError(true);
    }
  }

  useEffect(() => { load().finally(() => setLoading(false)); }, [token]);

  const onRefresh = useCallback(async () => {
    setRefreshing(true); await load(); setRefreshing(false);
  }, [token]);

  async function handleJoin(c: Challenge) {
    if (!token) return;
    setList(l => l.map(x => x.id === c.id ? { ...x, joined: true, status: 'active', daysDone: 0 } : x));
    try {
      await challenges.join(token, c.id);
    } catch (err: any) {
      setList(l => l.map(x => x.id === c.id ? { ...x, joined: false, status: null } : x));
      Alert.alert('Error', err.message);
      return;
    }

    // Mirror the challenge into the user's habit list so it shows up in
    // Discipline → Build (or Control). The challenge itself is already
    // joined at this point — any habit-creation failure is purely cosmetic
    // (no mirror in the habit list), so we never roll back the join.
    const category = inferHabitCategory(c);
    try {
      await tasks.create(token, {
        name: c.title.trim(),
        category,
        score: 5,
        trackCount: category === 'control',
        countUnit: null,
      });
    } catch (err: any) {
      const msg = String(err?.message ?? '').toLowerCase();
      const isDup   = msg.includes('exist') || msg.includes('duplicate') || msg.includes('unique');
      const isLimit = msg.includes('limit');
      if (isDup) {
        // Same-name habit already exists — it'll just inherit the yellow border. No-op.
      } else if (isLimit) {
        Alert.alert(
          'Challenge started',
          "You've hit your 80-habit limit, so this challenge won't show up in your Discipline list. " +
          'Archive an unused habit to make room, then re-join.'
        );
      } else {
        Alert.alert('Habit not added', err?.message ?? 'Could not add this challenge as a habit.');
      }
    }
  }

  async function handleAbandon(c: Challenge) {
    Alert.alert('ABANDON', `Stop "${c.title.toUpperCase()}"?`, [
      { text: 'Cancel', style: 'cancel' },
      {
        text: 'Abandon', style: 'destructive', onPress: async () => {
          setList(l => l.map(x => x.id === c.id ? { ...x, joined: false, status: 'abandoned' } : x));
          try { await challenges.abandon(token!, c.id); } catch {}
        },
      },
    ]);
  }

  /** Spend a repair to buy back a missed day. Confirmed rather than instant —
   *  they're capped, so burning one by mis-tap would be a real loss. */
  async function handleRepair(c: Challenge) {
    if (!token) return;
    Alert.alert(
      'REPAIR THIS RUN',
      `Buy back a missed day on "${c.title.toUpperCase()}"?\n\n` +
      `${c.repairsLeft} repair${c.repairsLeft === 1 ? '' : 's'} left. You don't get more.`,
      [
        { text: 'Not yet', style: 'cancel' },
        {
          text: 'Repair', onPress: async () => {
            try {
              const r = await challenges.repair(token, c.id);
              setList(l => l.map(x => x.id === c.id ? {
                ...x,
                status: 'active',
                repairsUsed: r.repairsUsed,
                repairsLeft: r.repairsLeft,
                missAllowance: x.missAllowance + 1,
                atRisk: false,
              } : x));
            } catch (err: any) {
              Alert.alert('Could not repair', err?.message ?? 'Try again in a moment.');
            }
          },
        },
      ]
    );
  }

  async function handleCreate() {
    if (!token) return;
    if (!formTitle.trim()) {
      Alert.alert('Add a title', 'Give your challenge a name before launching it.');
      return;
    }
    setCreating(true);
    try {
      const created = await challenges.create(token, {
        title: formTitle.trim(),
        description: formDesc.trim() || undefined,
        domain: formTheme, // store the theme key as the domain
        durationDays: formDays,
      });
      setList(l => [created, ...l]);
      setShowCreate(false);
      setFormTitle(''); setFormDesc(''); setFormTheme('physical'); setFormDays(30);
    } catch (err: any) {
      Alert.alert('Couldn’t create challenge', err?.message || 'Please try again.');
    }
    finally { setCreating(false); }
  }

  const active    = list.filter(c => c.status === 'active');
  // Broken runs stay on the rail rather than disappearing: the card is where the
  // REPAIR button lives, so hiding them would make the repair unreachable.
  const broken    = list.filter(c => c.status === 'failed');
  const running   = [...active, ...broken];
  const completed = list
    .filter(c => c.status === 'completed')
    .sort((a, b) => (b.completedAt ?? '').localeCompare(a.completedAt ?? ''));
  // A finished challenge is no longer on offer — it belongs in the record below,
  // not back in Explore as though it were never done.
  const available = list.filter(c => !c.joined || c.status === 'abandoned');

  if (loading) return <LoadingScreen />;

  return (
    <DarkBackground><SafeAreaView style={s.safe} edges={['top']}>
      {/* Top bar — matches the rest of the app */}
      <View style={s.topBar}>
        <View>
          <Text style={[s.modeLabel, { color: theme.textSecondary, fontFamily: 'Inter_700Bold' }]}>CHALLENGES</Text>
          <Text style={[s.modeTitle, { color: theme.text, fontFamily: 'Inter_900Black' }]}>GRITTT</Text>
        </View>
        <View style={{ flex: 1 }} />
        <TouchableOpacity
          style={[s.topIcon, { borderColor: theme.text }]}
          onPress={() => setShowCreate(true)}
        >
          <Ionicons name="add" size={15} color={theme.text} />
        </TouchableOpacity>
        <TouchableOpacity
          style={[s.topIcon, { borderColor: theme.border }]}
          onPress={() => router.push('/(tabs)/ai')}
        >
          <Ionicons name="sparkles" size={15} color="#34C759" />
        </TouchableOpacity>
        <TouchableOpacity
          style={[s.topIcon, { borderColor: theme.border }]}
          onPress={() => router.push('/(tabs)/profile')}
        >
          <Ionicons name="settings-outline" size={15} color={theme.text} />
        </TouchableOpacity>
      </View>

      <ScrollView
        contentContainerStyle={s.scroll}
        showsVerticalScrollIndicator={false}
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} tintColor={theme.text} />}
      >
        {/* Active */}
        {running.length > 0 && (
          <View style={tr.section}>
            <View style={tr.header}>
              <View style={tr.headerLeft}>
                <View style={[tr.accentDot, { backgroundColor: '#B8F23A' }]} />
                <Text style={[tr.label, { color: theme.text, fontFamily: 'Inter_900Black' }]}>
                  ACTIVE · {active.length}
                </Text>
                {broken.length > 0 && (
                  <Text style={[tr.label, { color: theme.danger, fontFamily: 'Inter_900Black' }]}>
                    · {broken.length} BROKEN
                  </Text>
                )}
              </View>
              <Text style={[tr.hint, { color: theme.textSecondary, fontFamily: 'Inter_700Bold' }]}>SWIPE →</Text>
            </View>
            <ScrollView
              horizontal
              showsHorizontalScrollIndicator={false}
              contentContainerStyle={tr.row}
              decelerationRate="fast"
              snapToInterval={ACTIVE_CARD_W + 12}
            >
              {running.map(c => (
                <ActiveCard
                  key={c.id}
                  challenge={c}
                  theme={theme}
                  token={token}
                  width={ACTIVE_CARD_W}
                  onPress={() => setDetail(c)}
                  onAbandon={() => handleAbandon(c)}
                  onRepair={() => handleRepair(c)}
                />
              ))}
            </ScrollView>
          </View>
        )}

        {/* Completed — the record. Finished runs leave the Active rail, but they
            shouldn't vanish: the count of things you saw through is the whole
            point of a discipline app. */}
        {completed.length > 0 && (
          <View style={tr.section}>
            <View style={tr.header}>
              <View style={tr.headerLeft}>
                <View style={[tr.accentDot, { backgroundColor: theme.accent }]} />
                <Text style={[tr.label, { color: theme.text, fontFamily: 'Inter_900Black' }]}>
                  COMPLETED · {completed.length}
                </Text>
              </View>
              <Text style={[tr.hint, { color: theme.textSecondary, fontFamily: 'Inter_700Bold' }]}>
                {completed.reduce((n, c) => n + c.durationDays, 0)} DAYS BANKED
              </Text>
            </View>

            <View style={done.list}>
              {completed.map(c => {
                const t = themeForDomain(c.domain);
                return (
                  <View
                    key={c.id}
                    style={[done.row, { backgroundColor: theme.card, borderColor: theme.border }]}
                  >
                    <Medal glyph={motifFor(c.title, t.key)} tier={tierForDays(c.durationDays)}
                      size={38} id={`done-${c.id}`} />
                    <View style={done.body}>
                      <Text
                        numberOfLines={1}
                        style={[done.title, { color: theme.text, fontFamily: 'Inter_900Black' }]}
                      >
                        {c.title.toUpperCase()}
                      </Text>
                      <Text style={[done.meta, { color: theme.textTertiary, fontFamily: 'Inter_500Medium' }]}>
                        {t.label} · {c.durationDays} DAYS
                        {c.completedAt
                          ? ` · ${new Date(c.completedAt).toLocaleDateString(undefined, { month: 'short', day: 'numeric' })}`
                          : ''}
                      </Text>
                    </View>
                    <Text style={[done.streak, { color: t.dot, fontFamily: 'SpaceGrotesk_700Bold' }]}>
                      {c.durationDays}
                    </Text>
                    <TouchableOpacity
                      style={[done.share, { borderColor: theme.border }]}
                      onPress={() => shareChallenge(shareCard.share, c, token)}
                      hitSlop={{ top: 6, bottom: 6, left: 6, right: 6 }}
                      activeOpacity={0.75}
                    >
                      <Ionicons name="share-outline" size={14} color={theme.textSecondary} />
                    </TouchableOpacity>
                  </View>
                );
              })}
            </View>
          </View>
        )}

        {/* Explore — themed horizontal rows */}
        {THEME_ROWS.map(row => {
          const items = available.filter(c => row.matches.includes(c.domain));
          if (items.length === 0) return null;
          return (
            <ThemeRow
              key={row.key}
              label={row.label}
              count={items.length}
              accent={row.dot}
              challenges={items}
              theme={theme}
              onPressCard={c => setDetail(c)}
              onShareCard={c => shareChallenge(shareCard.share, c, token)}
            />
          );
        })}

        {available.length === 0 && active.length === 0 && (
          loadError ? (
            <ErrorState message="Couldn't load challenges." onRetry={() => { setLoading(true); load().finally(() => setLoading(false)); }} />
          ) : (
            <View style={s.empty}>
              <Text style={[s.emptyTitle, { color: theme.textSecondary, fontFamily: 'Inter_900Black' }]}>
                NO CHALLENGES
              </Text>
              <Text style={[s.emptySub, { color: theme.textSecondary, fontFamily: 'Inter_400Regular' }]}>
                Tap + to create your first one
              </Text>
            </View>
          )
        )}

        {/* Footer */}
        <View style={[s.footer, { borderTopColor: theme.border }]}>
          <Text style={[s.footerQuote, { color: theme.textSecondary, fontFamily: 'Inter_400Regular' }]}>
            "A challenge is just a habit you haven't committed to yet."
          </Text>
          <View style={s.footerRule}>
            <View style={[s.footerLine, { backgroundColor: theme.text }]} />
            <Text style={[s.footerLabel, { color: theme.text, fontFamily: 'Inter_700Bold' }]}>GRITTT MANUAL</Text>
            <View style={[s.footerLine, { backgroundColor: theme.text }]} />
          </View>
        </View>
      </ScrollView>

      {/* Off-screen poster that share buttons capture */}
      {shareCard.element}

      {/* Detail modal */}
      <ChallengeDetailModal
        challenge={detail}
        theme={theme}
        token={token}
        onClose={() => setDetail(null)}
        onJoin={c => { handleJoin(c); setDetail(null); }}
        onAbandon={c => { handleAbandon(c); setDetail(null); }}
      />

      {/* Create Modal */}
      <Modal visible={showCreate} animationType="slide" presentationStyle="pageSheet">
        <KeyboardAvoider
          style={[s.modal, { backgroundColor: theme.bg }]}>
          <View style={[s.modalHandle, { backgroundColor: theme.border }]} />
          <View style={[s.modalHeader, { borderBottomColor: theme.border }]}>
            <Text style={[s.modalTitle, { color: theme.text, fontFamily: 'Inter_900Black' }]}>NEW CHALLENGE</Text>
            <TouchableOpacity onPress={() => { setShowCreate(false); setFormTitle(''); }}>
              <Ionicons name="close" size={20} color={theme.textSecondary} />
            </TouchableOpacity>
          </View>

          <ScrollView contentContainerStyle={s.modalBody} keyboardShouldPersistTaps="handled">
            <FieldLabel label="TITLE" theme={theme} />
            <TextInput
              style={[s.input, { color: theme.text, borderColor: theme.border, fontFamily: 'Inter_700Bold' }]}
              value={formTitle}
              onChangeText={setFormTitle}
              placeholder="E.G. NO PHONE IN BED"
              placeholderTextColor={theme.textSecondary}
              autoCapitalize="characters"
              returnKeyType="done"
            />

            <FieldLabel label="DESCRIPTION" optional theme={theme} />
            <TextInput
              style={[s.input, s.inputMulti, { color: theme.text, borderColor: theme.border, fontFamily: 'Inter_500Medium' }]}
              value={formDesc}
              onChangeText={setFormDesc}
              placeholder="What does winning look like?"
              placeholderTextColor={theme.textSecondary}
              multiline
              numberOfLines={3}
            />

            <FieldLabel label="THEME" theme={theme} />
            <View style={s.domainGrid}>
              {THEME_ROWS.map(row => {
                const active = formTheme === row.key;
                return (
                  <TouchableOpacity
                    key={row.key}
                    style={[
                      s.domainChip,
                      { borderColor: active ? row.dot : theme.border },
                      active && { backgroundColor: row.dot + '15' },
                    ]}
                    onPress={() => setFormTheme(row.key)}
                  >
                    <View style={[s.domainDot, { backgroundColor: row.dot }]} />
                    <Text style={[
                      s.domainLabel,
                      { fontFamily: 'Inter_700Bold' },
                      active ? { color: row.dot } : { color: theme.textSecondary },
                    ]}>
                      {row.label}
                    </Text>
                  </TouchableOpacity>
                );
              })}
            </View>

            <FieldLabel label="DURATION" theme={theme} />
            <View style={s.durationRow}>
              {DURATION_OPTIONS.map(d => (
                <TouchableOpacity
                  key={d}
                  style={[
                    s.durationChip,
                    { borderColor: formDays === d ? theme.text : theme.border },
                    formDays === d && { backgroundColor: theme.text },
                  ]}
                  onPress={() => setFormDays(d)}
                >
                  <Text style={[
                    s.durationText,
                    { fontFamily: 'SpaceGrotesk_700Bold' },
                    formDays === d ? { color: theme.bg } : { color: theme.textSecondary },
                  ]}>
                    {d}D
                  </Text>
                </TouchableOpacity>
              ))}
            </View>

            <TouchableOpacity
              style={[
                s.submitBtn,
                { backgroundColor: theme.tabActiveBg, opacity: creating ? 0.5 : (formTitle.trim() ? 1 : 0.7) },
              ]}
              onPress={handleCreate}
              disabled={creating}
              activeOpacity={0.85}
            >
              <Text style={[s.submitBtnText, { color: theme.tabActiveText, fontFamily: 'Inter_900Black' }]}>
                {creating ? 'CREATING...' : 'LAUNCH CHALLENGE'}
              </Text>
            </TouchableOpacity>
          </ScrollView>
        </KeyboardAvoider>
      </Modal>
    </SafeAreaView>
    </DarkBackground>
  );
}

// ── Horizontal theme row ──────────────────────────────────────────────────────

function ThemeRow({
  label, count, accent, challenges: items, theme, onPressCard, onShareCard,
}: {
  label: string;
  count: number;
  accent?: string;
  challenges: Challenge[];
  theme: AppTheme;
  onPressCard: (c: Challenge) => void;
  onShareCard: (c: Challenge) => void;
}) {
  return (
    <View style={tr.section}>
      <View style={tr.header}>
        <View style={tr.headerLeft}>
          {!!accent && <View style={[tr.accentDot, { backgroundColor: accent }]} />}
          <Text style={[tr.label, { color: theme.text, fontFamily: 'Inter_900Black' }]}>
            {label} · {count}
          </Text>
        </View>
        <Text style={[tr.hint, { color: theme.textSecondary, fontFamily: 'Inter_700Bold' }]}>SEE ALL</Text>
      </View>
      <ScrollView
        horizontal
        showsHorizontalScrollIndicator={false}
        contentContainerStyle={tr.row}
        decelerationRate="fast"
        snapToInterval={CARD_W + 12}
      >
        {items.map(c => (
          <ChallengeCard key={c.id} challenge={c} theme={theme} onPress={() => onPressCard(c)} onShare={() => onShareCard(c)} />
        ))}
      </ScrollView>
    </View>
  );
}

const tr = StyleSheet.create({
  section:    { marginBottom: 8 },
  header:     { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', paddingHorizontal: 20, paddingTop: 20, paddingBottom: 12 },
  headerLeft: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  accentDot:  { width: 7, height: 7, borderRadius: 4 },
  label:      { fontSize: 11, letterSpacing: 1.5 },
  hint:       { fontSize: 11 },
  row:        { paddingHorizontal: 16, gap: 12, paddingBottom: 4 },
});

// ── Challenge card (horizontal) ───────────────────────────────────────────────

function ChallengeCard({ challenge: c, theme, onPress, onShare }: {
  challenge: Challenge; theme: any; onPress: () => void; onShare: () => void;
}) {
  const t      = themeForDomain(c.domain);
  const points = (c.benefits ?? []).slice(0, 3);

  return (
    <TouchableOpacity
      style={[cc.card, { width: CARD_W, backgroundColor: theme.card, borderColor: theme.border }]}
      onPress={onPress}
      activeOpacity={0.85}
    >
      {/* Cover art, bled to the card's edges (the card clips its corners) */}
      <View style={cc.cover}>
        <ChallengeCover title={c.title} themeKey={t.key} color={t.dot} durationDays={c.durationDays}
          habitCategory={c.habitCategory} width={CARD_W - 2} height={118} radius={0} />
      </View>

      {/* Theme pill */}
      <View style={cc.top}>
        <View style={[cc.themePill, { backgroundColor: t.dot + '22' }]}>
          <View style={[cc.themeDot, { backgroundColor: t.dot }]} />
          <Text style={[cc.themeLabel, { color: t.dot, fontFamily: 'Inter_900Black' }]}>{t.label}</Text>
        </View>
      </View>

      {/* Title */}
      <Text style={[cc.title, { color: theme.text, fontFamily: 'Inter_900Black' }]} numberOfLines={2}>
        {c.title.toUpperCase()}
      </Text>

      {/* Bullet points */}
      <View style={cc.points}>
        {points.map((pt, i) => (
          <View key={i} style={cc.pointRow}>
            <View style={[cc.bullet, { backgroundColor: t.dot }]} />
            <Text style={[cc.pointText, { color: theme.textSecondary, fontFamily: 'Inter_700Bold' }]}>{pt}</Text>
          </View>
        ))}
      </View>

      <View style={{ flex: 1 }} />

      {/* Start + Share row */}
      <View style={cc.actionRow}>
        <TouchableOpacity style={[cc.startBtn, { backgroundColor: theme.inverse, flex: 1 }]} onPress={onPress} activeOpacity={0.85}>
          <Text style={[cc.startText, { color: theme.inverseText, fontFamily: 'Inter_900Black' }]}>START →</Text>
        </TouchableOpacity>
        <TouchableOpacity
          style={[cc.shareBtn, { borderColor: theme.border }]}
          onPress={onShare}
          activeOpacity={0.75}
        >
          <Ionicons name="share-outline" size={16} color={theme.textSecondary} />
        </TouchableOpacity>
      </View>

      {!c.isPreset && (
        <View style={[cc.customBadge, { backgroundColor: t.dot }]}>
          <Text style={[cc.customText, { color: '#FFF', fontFamily: 'Inter_900Black' }]}>CUSTOM</Text>
        </View>
      )}
    </TouchableOpacity>
  );
}

function ActiveCard({ challenge: c, theme, token, width, onPress, onAbandon, onRepair }: {
  challenge: Challenge; theme: any; token: string | null;
  width?: number; onPress?: () => void; onAbandon: () => void; onRepair: () => void;
}) {
  const t          = themeForDomain(c.domain);
  const pct        = Math.min(c.daysDone / c.durationDays, 1);
  const pctLabel   = Math.round(pct * 100);
  const daysLeft   = Math.max(c.durationDays - c.daysDone, 0);
  const isComplete = daysLeft === 0;
  const trend      = trendFor(c);

  // Real /challenges/:id/percentile endpoint. `percentile` is null until there
  // are enough other participants to compare against — we show an honest
  // "you're setting the pace" line in that case rather than inventing a number.
  const [serverPct, setServerPct] = useState<number | null>(null);
  const [hasOthers, setHasOthers] = useState<boolean>(false);
  useEffect(() => {
    if (!token) return;
    let alive = true;
    challenges.percentile(token, c.id)
      .then(r => { if (alive) { setServerPct(r.percentile); setHasOthers(r.totalOthers > 0); } })
      .catch(() => {});
    return () => { alive = false; };
  }, [token, c.id]);

  const percentile = serverPct ?? 0;
  const pColor     = percentile >= 60 ? '#22A664' : percentile >= 40 ? '#F0A12E' : '#E84A4A';

  return (
    <TouchableOpacity
      style={[ac.card, { width: width ?? ACTIVE_CARD_W, backgroundColor: theme.card, borderColor: t.dot }]}
      onPress={onPress}
      activeOpacity={0.85}
    >
      {/* Header: theme pill + close */}
      <View style={ac.header}>
        <View style={[ac.themePill, { backgroundColor: t.dot + '22' }]}>
          <Text style={[ac.themeLabel, { color: t.dot, fontFamily: 'Inter_900Black' }]}>
            {t.label} · {c.durationDays}D
          </Text>
        </View>
        <View style={{ flex: 1 }} />
        <TouchableOpacity onPress={onAbandon} hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}>
          <Ionicons name="close" size={16} color={theme.textSecondary} />
        </TouchableOpacity>
      </View>

      {/* Title */}
      <Text style={[ac.title, { color: theme.text, fontFamily: 'Inter_900Black' }]} numberOfLines={2}>
        {c.title.toUpperCase()}
      </Text>

      {/* Stat row: days done | days left */}
      <View style={ac.statRow}>
        <View style={ac.statCell}>
          <Text style={[ac.statBig, { color: theme.text, fontFamily: 'SpaceGrotesk_700Bold' }]}>
            {c.daysDone}
            <Text style={[ac.statBigSub, { color: theme.textMuted }]}>/{c.durationDays}</Text>
          </Text>
          <Text style={[ac.statLabel, { color: theme.textMuted, fontFamily: 'Inter_700Bold' }]}>DAYS DONE</Text>
        </View>
        <View style={[ac.statSep, { backgroundColor: theme.border }]} />
        <View style={ac.statCell}>
          <Text style={[ac.statBig, { color: isComplete ? '#22A664' : theme.text, fontFamily: 'SpaceGrotesk_700Bold' }]}>
            {isComplete ? '✓' : daysLeft}
          </Text>
          <Text style={[ac.statLabel, { color: theme.textMuted, fontFamily: 'Inter_700Bold' }]}>
            {isComplete ? 'COMPLETE' : 'DAYS LEFT'}
          </Text>
        </View>
      </View>

      {/* Progress dot grid */}
      <View style={ac.progressWrap}>
        <View style={ac.progressMeta}>
          <Text style={[ac.progressPct, { color: theme.textSecondary, fontFamily: 'Inter_700Bold' }]}>
            {pctLabel}% COMPLETE
          </Text>
          <Text style={[ac.trendLabel, { color: trend.color, fontFamily: 'Inter_900Black' }]}>
            {trend.label}
          </Text>
        </View>
        <View style={ac.dotsGrid}>
          {Array.from({ length: c.durationDays }).map((_, i) => (
            <View key={i} style={[ac.dot, {
              backgroundColor: i < c.daysDone
                ? t.dot
                : i === c.daysDone
                  ? t.dot + '55'
                  : theme.surfaceStrong,
            }]} />
          ))}
        </View>
      </View>

      {/* Misses. A run can survive `missAllowance` of them; past that it fails.
          Showing the budget explicitly is the point — a silent counter that only
          goes up gives no reason to act before it's too late. */}
      {(c.daysMissed > 0 || c.status === 'failed') && (
        <View style={[ac.missRow, {
          backgroundColor: c.status === 'failed' ? theme.danger + '1F' : theme.heatSoft,
          borderColor: c.status === 'failed' ? theme.danger : theme.heat,
        }]}>
          <Text style={[ac.missText, {
            color: c.status === 'failed' ? theme.danger : theme.heat,
            fontFamily: 'Inter_700Bold',
          }]}>
            {c.status === 'failed'
              ? `BROKEN · ${c.daysMissed} MISSED`
              : c.atRisk
                ? `MISSED YESTERDAY · ${c.daysMissed}/${c.missAllowance} USED`
                : `${c.daysMissed}/${c.missAllowance} MISSES USED`}
          </Text>
          {(c.status === 'failed' || c.atRisk) && c.repairsLeft > 0 && (
            <TouchableOpacity
              onPress={onRepair}
              hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
              style={[ac.repairBtn, { backgroundColor: theme.accent }]}
            >
              <Text style={[ac.repairText, { color: theme.accentText, fontFamily: 'Inter_900Black' }]}>
                REPAIR · {c.repairsLeft}
              </Text>
            </TouchableOpacity>
          )}
        </View>
      )}

      {/* What actually proves a day. A tick is self-reported; a workout log is a
          second deliberate act, so it's worth saying which one is in force. */}
      {c.verifySource !== 'habit' && (
        <Text style={[ac.verifyLine, { color: theme.textTertiary, fontFamily: 'Inter_500Medium' }]}>
          {c.verifySource === 'workout'
            ? `Counts when you log a workout${c.verifyMinMinutes ? ` of ${c.verifyMinMinutes}+ min` : ''}`
            : 'Counts when you log your food'}
        </Text>
      )}

      {/* Percentile — real server data only. When the server can't rank you yet
          (no/too-few other participants) we show an honest line instead of a
          made-up number. */}
      <Text style={[ac.percentileLine, { color: theme.textSecondary, fontFamily: 'Inter_500Medium' }]}>
        {serverPct == null
          ? (hasOthers
              ? <>Not enough data to rank you <Text style={{ color: t.dot, fontFamily: 'Inter_900Black' }}>yet</Text> — keep going.</>
              : <>You're the <Text style={{ color: t.dot, fontFamily: 'Inter_900Black' }}>first one in</Text> — set the pace.</>)
          : <>Better than{' '}
              <Text style={{ color: pColor, fontFamily: 'Inter_900Black' }}>{percentile}%</Text>
              {' '}of people on this challenge</>
        }
      </Text>
      {c.status === 'active' && (
        <BuddyStrip challenge={c} token={token} color={t.dot} theme={theme} myDays={c.daysDone} />
      )}
    </TouchableOpacity>
  );
}

// Completed record — deliberately quieter and denser than the active cards.
// These are a ledger to scan, not something to act on.
const done = StyleSheet.create({
  list:   { gap: 8, paddingHorizontal: 16 },
  row:    {
    flexDirection: 'row', alignItems: 'center', gap: 11,
    borderWidth: 1, borderRadius: 14, paddingVertical: 8, paddingHorizontal: 12,
  },
  share:  { width: 30, height: 30, borderRadius: 9, borderWidth: 1, alignItems: 'center', justifyContent: 'center' },
  body:   { flex: 1, gap: 3, minWidth: 0 },
  title:  { fontSize: 12.5, letterSpacing: 0.3 },
  meta:   { fontSize: 10, letterSpacing: 0.4 },
  streak: { fontSize: 19, letterSpacing: -0.5 },
});

const ac = StyleSheet.create({
  card:          { borderWidth: 1.5, borderRadius: 18, padding: 16, gap: 12 },
  header:        { flexDirection: 'row', alignItems: 'center' },
  themePill:     { paddingHorizontal: 10, paddingVertical: 5, borderRadius: 999 },
  themeLabel:    { fontSize: 9, letterSpacing: 1.5 },
  title:         { fontSize: 22, letterSpacing: -0.3, lineHeight: 25 },
  statRow:       { flexDirection: 'row', alignItems: 'center', gap: 0 },
  statCell:      { flex: 1, alignItems: 'center', gap: 3, paddingVertical: 6 },
  statBig:       { fontSize: 34, letterSpacing: -1, lineHeight: 36 },
  statBigSub:    { fontSize: 15 },
  statLabel:     { fontSize: 8, letterSpacing: 2 },
  statSep:       { width: 1, height: 36 },
  progressWrap:  { gap: 8 },
  progressMeta:  { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  progressPct:   { fontSize: 9, letterSpacing: 2 },
  trendLabel:    { fontSize: 9, letterSpacing: 1.5 },
  dotsGrid:      { flexDirection: 'row', flexWrap: 'wrap', gap: 3 },
  dot:           { width: 8, height: 6, borderRadius: 2 },
  percentileLine:{ fontSize: 11, lineHeight: 16 },
  missRow:      {
    flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between',
    gap: 8, marginTop: 10, paddingVertical: 7, paddingHorizontal: 10,
    borderRadius: 10, borderWidth: 1,
  },
  missText:     { fontSize: 9.5, letterSpacing: 1.1, flexShrink: 1 },
  repairBtn:    { paddingVertical: 4, paddingHorizontal: 9, borderRadius: 999 },
  repairText:   { fontSize: 9, letterSpacing: 0.8 },
  verifyLine:   { fontSize: 10.5, lineHeight: 15, marginTop: 8 },
});

const cc = StyleSheet.create({
  card:         { borderWidth: 1, borderRadius: 18, padding: 14, gap: 10, minHeight: 330, position: 'relative', overflow: 'hidden' },
  cover:        { marginTop: -14, marginHorizontal: -14, marginBottom: 2 },
  top:          { flexDirection: 'row', alignItems: 'center', gap: 8 },
  themePill:    { flexDirection: 'row', alignItems: 'center', gap: 5, paddingHorizontal: 9, paddingVertical: 5, borderRadius: 999 },
  themeDot:     { width: 5, height: 5, borderRadius: 3 },
  themeLabel:   { fontSize: 9, letterSpacing: 1.5 },
  title:        { fontSize: 17, letterSpacing: 0.3, lineHeight: 21 },
  points:       { gap: 6 },
  pointRow:     { flexDirection: 'row', alignItems: 'center', gap: 8 },
  bullet:       { width: 4, height: 4, borderRadius: 2, flexShrink: 0 },
  pointText:    { fontSize: 12, lineHeight: 16, flex: 1 },
  actionRow:    { flexDirection: 'row', gap: 8, marginTop: 4 },
  startBtn:     { paddingVertical: 12, borderRadius: 12, alignItems: 'center' },
  startText:    { fontSize: 11, letterSpacing: 3 },
  shareBtn:     { width: 44, height: 44, borderRadius: 12, borderWidth: 1, alignItems: 'center', justifyContent: 'center' },
  customBadge:  { position: 'absolute', top: 12, right: 12, paddingHorizontal: 7, paddingVertical: 3, borderRadius: 4 },
  customText:   { fontSize: 8, letterSpacing: 1.5 },
});

// ── Field label ───────────────────────────────────────────────────────────────

function FieldLabel({ label, optional, theme }: { label: string; optional?: boolean; theme: any }) {
  return (
    <Text style={[fl.label, { color: theme.textSecondary, fontFamily: 'Inter_700Bold' }]}>
      {label}{optional ? <Text style={{ opacity: 0.5 }}> OPTIONAL</Text> : ''}
    </Text>
  );
}

const fl = StyleSheet.create({
  label: { fontSize: 9, letterSpacing: 3 },
});

// ── Screen styles ─────────────────────────────────────────────────────────────

const s = StyleSheet.create({
  safe:       { flex: 1 },
  topBar:     { flexDirection: 'row', alignItems: 'center', paddingHorizontal: 16, paddingTop: 4, paddingBottom: 10, gap: 10 },
  modeLabel:  { fontSize: 10, letterSpacing: 2 },
  modeTitle:  { fontSize: 24, letterSpacing: -0.5, lineHeight: 26 },
  topIcon:    { width: 32, height: 32, borderRadius: 16, borderWidth: 1, alignItems: 'center', justifyContent: 'center' },
  scroll:     { paddingBottom: 40 },
  empty:      { alignItems: 'center', paddingVertical: 64, gap: 10 },
  emptyTitle: { fontSize: 14, letterSpacing: 2 },
  emptySub:   { fontSize: 12, opacity: 0.5 },
  footer:     { marginHorizontal: 24, marginTop: 48, paddingTop: 32, borderTopWidth: 1, alignItems: 'center', gap: 20, paddingBottom: 20 },
  footerQuote: { fontSize: 12, textAlign: 'center', lineHeight: 20, fontStyle: 'italic', maxWidth: 260 },
  footerRule: { flexDirection: 'row', alignItems: 'center', gap: 10, opacity: 0.15 },
  footerLine: { height: 1, width: 16 },
  footerLabel: { fontSize: 8, letterSpacing: 4 },
  modal:      { flex: 1, paddingTop: 8 },
  modalHandle: { width: 40, height: 4, borderRadius: 2, alignSelf: 'center', marginBottom: 8 },
  modalHeader: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', paddingHorizontal: 24, paddingVertical: 14, borderBottomWidth: 1 },
  modalTitle: { fontSize: 14, letterSpacing: 3 },
  modalBody:  { padding: 24, gap: 16, paddingBottom: 48 },
  input:      { borderWidth: 1, paddingHorizontal: 14, paddingVertical: 14, fontSize: 13, letterSpacing: 1, borderRadius: 0 },
  inputMulti: { height: 80, textAlignVertical: 'top', paddingTop: 12 },
  domainGrid: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  domainChip: { flexDirection: 'row', alignItems: 'center', gap: 8, paddingHorizontal: 14, paddingVertical: 10, borderWidth: 1.5, borderRadius: 0 },
  domainDot:  { width: 6, height: 6, borderRadius: 3 },
  domainLabel: { fontSize: 9, letterSpacing: 2 },
  durationRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  durationChip: { paddingHorizontal: 16, paddingVertical: 10, borderWidth: 1.5, borderRadius: 0, minWidth: 48, alignItems: 'center' },
  durationText: { fontSize: 11 },
  submitBtn:   { paddingVertical: 16, alignItems: 'center', borderRadius: 0, marginTop: 8 },
  submitBtnText: { fontSize: 10, letterSpacing: 4 },
});

// ── Challenge detail modal ────────────────────────────────────────────────────

function ChallengeDetailModal({
  challenge: c, theme, token, onClose, onJoin, onAbandon,
}: {
  challenge: Challenge | null;
  theme: AppTheme;
  token: string | null;
  onClose: () => void;
  onJoin: (c: Challenge) => void;
  onAbandon: (c: Challenge) => void;
}) {
  const [stats, setStats] = useState<DurationStats | null>(null);
  // Its own poster instance: a Modal is a separate native window, so the
  // screen's off-screen card isn't reliably drawable while this is up.
  const shareCard = useShareCard();

  // Reset + fetch the real cohort distribution whenever the modal opens.
  useEffect(() => {
    setStats(null);
    if (!token || !c) return;
    let alive = true;
    challenges.durationStats(token, c.id)
      .then(r => { if (alive) setStats(r); })
      .catch(() => {});
    return () => { alive = false; };
  }, [token, c?.id]);

  if (!c) return null;
  const t            = themeForDomain(c.domain);
  const instructions = instructionsFor(c);
  const benefits     = c.benefits ?? [];
  const participants = c.participantCount;
  const isActive     = c.joined && c.status === 'active';
  const pct          = isActive ? Math.min(c.daysDone / c.durationDays, 1) : 0;

  return (
    <Modal
      visible={!!c}
      animationType="slide"
      presentationStyle="pageSheet"
      onRequestClose={onClose}
    >
      <View style={[dm.root, { backgroundColor: theme.bg }]}>
        <View style={[dm.handle, { backgroundColor: theme.border }]} />

        {/* Header */}
        <View style={[dm.header, { borderBottomColor: theme.border }]}>
          <View style={[dm.themePill, { backgroundColor: t.dot + '20' }]}>
            <View style={[dm.themeDot, { backgroundColor: t.dot }]} />
            <Text style={[dm.themeLabel, { color: t.dot, fontFamily: 'Inter_900Black' }]}>{t.label}</Text>
          </View>
          <View style={{ flex: 1 }} />
          <TouchableOpacity
            onPress={() => shareChallenge(shareCard.share, c, token)}
            hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
            style={{ marginRight: 12 }}
          >
            <Ionicons name="share-outline" size={20} color={theme.textSecondary} />
          </TouchableOpacity>
          <TouchableOpacity onPress={onClose} hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}>
            <Ionicons name="close" size={22} color={theme.textSecondary} />
          </TouchableOpacity>
        </View>

        <ScrollView contentContainerStyle={dm.body} showsVerticalScrollIndicator={false}>
          <ChallengeCover title={c.title} themeKey={t.key} color={t.dot} durationDays={c.durationDays}
            habitCategory={c.habitCategory} width={SCREEN_W - 48} height={170} radius={16} />

          {/* Title */}
          <Text style={[dm.title, { color: theme.text, fontFamily: 'Inter_900Black' }]}>
            {c.title.toUpperCase()}
          </Text>

          {/* Quick stats row */}
          <View style={[dm.statsRow, { borderColor: theme.border }]}>
            <View style={dm.statCell}>
              <Text style={[dm.statBig, { color: theme.text, fontFamily: 'SpaceGrotesk_700Bold' }]}>
                {c.durationDays}
              </Text>
              <Text style={[dm.statLabel, { color: theme.textMuted, fontFamily: 'Inter_700Bold' }]}>DAYS</Text>
            </View>
            <View style={[dm.statSep, { backgroundColor: theme.border }]} />
            <View style={dm.statCell}>
              <Text style={[dm.statBig, { color: theme.text, fontFamily: 'SpaceGrotesk_700Bold' }]}>
                {participants.toLocaleString()}
              </Text>
              <Text style={[dm.statLabel, { color: theme.textMuted, fontFamily: 'Inter_700Bold' }]}>PEOPLE IN</Text>
            </View>
            {isActive && (
              <>
                <View style={[dm.statSep, { backgroundColor: theme.border }]} />
                <View style={dm.statCell}>
                  <Text style={[dm.statBig, { color: t.dot, fontFamily: 'SpaceGrotesk_700Bold' }]}>
                    {Math.round(pct * 100)}%
                  </Text>
                  <Text style={[dm.statLabel, { color: theme.textMuted, fontFamily: 'Inter_700Bold' }]}>DONE</Text>
                </View>
              </>
            )}
          </View>

          {/* Description (if any) */}
          {!!c.description?.trim() && (
            <View style={dm.section}>
              <Text style={[dm.sectionLabel, { color: theme.textSecondary, fontFamily: 'Inter_700Bold' }]}>
                THE PROMISE
              </Text>
              <Text style={[dm.sectionBody, { color: theme.text, fontFamily: 'Inter_500Medium' }]}>
                {c.description}
              </Text>
            </View>
          )}

          {/* What to do */}
          <View style={dm.section}>
            <Text style={[dm.sectionLabel, { color: theme.textSecondary, fontFamily: 'Inter_700Bold' }]}>
              WHAT YOU NEED TO DO
            </Text>
            <Text style={[dm.sectionBody, { color: theme.text, fontFamily: 'Inter_500Medium' }]}>
              {instructions}
            </Text>
          </View>

          {/* Benefits */}
          {benefits.length > 0 && (
            <View style={dm.section}>
              <Text style={[dm.sectionLabel, { color: theme.textSecondary, fontFamily: 'Inter_700Bold' }]}>
                WHAT YOU GAIN
              </Text>
              <View style={dm.benefitGrid}>
                {benefits.map((b, i) => (
                  <View key={i} style={[dm.benefitChip, { borderColor: t.dot + '60', backgroundColor: t.dot + '12' }]}>
                    <View style={[dm.benefitDot, { backgroundColor: t.dot }]} />
                    <Text style={[dm.benefitText, { color: theme.text, fontFamily: 'Inter_700Bold' }]}>
                      {b}
                    </Text>
                  </View>
                ))}
              </View>
            </View>
          )}

          {/* The Journey — live cohort presence + the climb */}
          <View style={dm.section}>
            <ChallengeJourney challenge={c} stats={stats} theme={theme} accent={t.dot} active={isActive} />
          </View>

          {/* Primary action */}
          {isActive ? (
            <TouchableOpacity
              style={[dm.btnDanger, { borderColor: '#EF4444' }]}
              onPress={() => onAbandon(c)}
              activeOpacity={0.85}
            >
              <Ionicons name="close-circle-outline" size={16} color="#EF4444" />
              <Text style={[dm.btnDangerText, { color: '#EF4444', fontFamily: 'Inter_900Black' }]}>
                ABANDON CHALLENGE
              </Text>
            </TouchableOpacity>
          ) : (
            <TouchableOpacity
              style={[dm.btnPrimary, { backgroundColor: theme.inverse }]}
              onPress={() => onJoin(c)}
              activeOpacity={0.85}
            >
              <Text style={[dm.btnPrimaryText, { color: theme.inverseText, fontFamily: 'Inter_900Black' }]}>
                ACCEPT THE CHALLENGE →
              </Text>
            </TouchableOpacity>
          )}
        </ScrollView>
        {shareCard.element}
      </View>
    </Modal>
  );
}

const dm = StyleSheet.create({
  root:             { flex: 1, paddingTop: 8 },
  handle:           { width: 40, height: 4, borderRadius: 2, alignSelf: 'center', marginBottom: 8 },
  header:           { flexDirection: 'row', alignItems: 'center', paddingHorizontal: 20, paddingVertical: 14, borderBottomWidth: 1 },
  themePill:        { flexDirection: 'row', alignItems: 'center', gap: 6, paddingHorizontal: 10, paddingVertical: 5, borderRadius: 8 },
  themeDot:         { width: 6, height: 6, borderRadius: 3 },
  themeLabel:       { fontSize: 9, letterSpacing: 1.5 },
  body:             { padding: 24, paddingBottom: 48, gap: 22 },
  title:            { fontSize: 26, letterSpacing: -0.5, lineHeight: 30 },
  statsRow:         { flexDirection: 'row', alignItems: 'center', borderWidth: 1, borderRadius: 12, paddingVertical: 14 },
  statCell:         { flex: 1, alignItems: 'center', gap: 4 },
  statBig:          { fontSize: 20, letterSpacing: -0.5 },
  statLabel:        { fontSize: 8, letterSpacing: 1.8 },
  statSep:          { width: 1, height: 32 },
  section:          { gap: 8 },
  sectionLabel:     { fontSize: 9, letterSpacing: 3 },
  sectionBody:      { fontSize: 14, lineHeight: 20 },
  benefitGrid:      { flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginTop: 2 },
  benefitChip:      { flexDirection: 'row', alignItems: 'center', gap: 7, paddingHorizontal: 12, paddingVertical: 9, borderRadius: 8, borderWidth: 1 },
  benefitDot:       { width: 5, height: 5, borderRadius: 3 },
  benefitText:      { fontSize: 11, letterSpacing: 0.5 },
  participantsLine: { fontSize: 12, lineHeight: 18, textAlign: 'center', marginTop: 4 },
  heatmapBtn:       { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8, paddingVertical: 12, borderWidth: 2, borderRadius: 10 },
  heatmapBtnText:   { fontSize: 11, letterSpacing: 2.5, flex: 0 },
  heatmapCard:      { borderWidth: 2, borderRadius: 12, padding: 16, gap: 14 },
  heatmapTitle:    { fontSize: 11, letterSpacing: 2 },
  heatmapSub:       { fontSize: 11, lineHeight: 16 },
  heatRows:         { gap: 8, marginTop: 4 },
  heatRow:          { flexDirection: 'row', alignItems: 'center', gap: 10 },
  heatLabel:        { width: 56, fontSize: 10, letterSpacing: 0.3 },
  heatTrack:        { flex: 1, height: 10, borderRadius: 3, overflow: 'hidden' },
  heatFill:         { height: '100%', borderRadius: 3 },
  heatCount:        { width: 32, textAlign: 'right', fontSize: 12 },
  heatmapFootnote:  { fontSize: 10, textAlign: 'center', marginTop: 2 },
  btnPrimary:       { paddingVertical: 16, alignItems: 'center', borderRadius: 10, marginTop: 8 },
  btnPrimaryText:   { fontSize: 12, letterSpacing: 3 },
  btnDanger:        { paddingVertical: 14, alignItems: 'center', borderRadius: 10, borderWidth: 1.5, flexDirection: 'row', justifyContent: 'center', gap: 8, marginTop: 8 },
  btnDangerText:    { fontSize: 11, letterSpacing: 3 },
});
