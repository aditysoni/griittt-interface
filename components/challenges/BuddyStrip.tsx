import React, { useCallback, useEffect, useState } from 'react';
import { ActivityIndicator, Alert, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { Buddy, invites } from '../../lib/api';
import { inviteFriend } from '../../lib/invites';
import { track } from '../../lib/analytics';

/**
 * Accountability on an active challenge: who's doing it with you, how far they are,
 * a nudge when they're behind, and the way to bring someone in. Friends are the
 * strongest reason people don't quit — so this sits on the card itself, not in a menu.
 */
export function BuddyStrip({ challenge, token, color, theme, myDays }: {
  challenge: { id: string; title: string; durationDays: number };
  token: string | null; color: string; theme: any; myDays: number;
}) {
  const [buddies, setBuddies] = useState<Buddy[] | null>(null);
  const [busy, setBusy] = useState<string | null>(null);

  const load = useCallback(() => {
    if (!token) return;
    invites.buddies(token, challenge.id).then(setBuddies).catch(() => setBuddies([]));
  }, [token, challenge.id]);
  useEffect(() => { load(); }, [load]);

  async function nudge(b: Buddy) {
    if (!token) return;
    setBusy(b.id);
    try {
      await invites.nudge(token, challenge.id, b.id);
      track('nudge_sent', { behind: b.daysDone < myDays });
      setBuddies(list => (list ?? []).map(x => (x.id === b.id ? { ...x, canNudge: false } : x)));
    } catch (e: any) {
      Alert.alert(e?.status === 429 ? 'Already nudged' : "Couldn't nudge", e?.message ?? 'Try again.');
    } finally {
      setBusy(null);
    }
  }

  async function invite() {
    if (!token) return;
    setBusy('invite');
    try { await inviteFriend(token, challenge); }
    catch (e: any) { Alert.alert("Couldn't create the invite", e?.message ?? 'Try again.'); }
    finally { setBusy(null); }
  }

  if (buddies === null) return null;
  return (
    <View style={[st.wrap, { borderTopColor: theme.border }]}>
      {buddies.map(b => {
        const pct = Math.min(b.daysDone / b.durationDays, 1);
        const left = b.status !== 'active';
        return (
          <View key={b.id} style={st.row}>
            <View style={[st.avatar, { backgroundColor: color + '33' }]}>
              <Text style={[st.initial, { color }]}>{b.name.charAt(0).toUpperCase()}</Text>
            </View>
            <View style={{ flex: 1, gap: 4 }}>
              <Text style={[st.name, { color: theme.text }]} numberOfLines={1}>
                {b.name} <Text style={{ color: theme.textTertiary, fontFamily: 'Inter_600SemiBold' }}>
                  {left ? (b.status === 'completed' ? '· finished 🏆' : '· stepped out') : `· ${b.daysDone}/${b.durationDays}`}
                </Text>
              </Text>
              <View style={[st.track, { backgroundColor: theme.surfaceStrong }]}>
                <View style={[st.fill, { width: `${Math.max(pct * 100, 3)}%`, backgroundColor: color }]} />
              </View>
            </View>
            {!left && (
              <TouchableOpacity onPress={() => nudge(b)} disabled={!b.canNudge || busy === b.id}
                style={[st.nudge, { borderColor: b.canNudge ? color : theme.border }]}>
                {busy === b.id ? <ActivityIndicator size="small" color={color} /> : (
                  <Text style={[st.nudgeText, { color: b.canNudge ? color : theme.textTertiary }]}>{b.canNudge ? 'NUDGE 👀' : 'NUDGED'}</Text>
                )}
              </TouchableOpacity>
            )}
          </View>
        );
      })}
      <TouchableOpacity onPress={invite} disabled={busy === 'invite'} style={st.invite} activeOpacity={0.7}>
        {busy === 'invite' ? <ActivityIndicator size="small" color={theme.text} /> : <Ionicons name="person-add-outline" size={16} color={theme.text} />}
        <Text style={[st.inviteText, { color: theme.text }]}>
          {buddies.length ? 'Invite another friend' : 'Invite a friend — do it together'}
        </Text>
      </TouchableOpacity>
    </View>
  );
}

const st = StyleSheet.create({
  wrap: { borderTopWidth: 1, marginTop: 12, paddingTop: 10, gap: 10 },
  row: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  avatar: { width: 30, height: 30, borderRadius: 15, alignItems: 'center', justifyContent: 'center' },
  initial: { fontFamily: 'Inter_900Black', fontSize: 13 },
  name: { fontFamily: 'Inter_800ExtraBold', fontSize: 13 },
  track: { height: 5, borderRadius: 3, overflow: 'hidden' },
  fill: { height: 5, borderRadius: 3 },
  nudge: { borderWidth: 1, borderRadius: 999, paddingHorizontal: 10, paddingVertical: 6, minWidth: 74, alignItems: 'center' },
  nudgeText: { fontFamily: 'Inter_900Black', fontSize: 10, letterSpacing: 1 },
  invite: { flexDirection: 'row', alignItems: 'center', gap: 8, paddingVertical: 4 },
  inviteText: { fontFamily: 'Inter_700Bold', fontSize: 13 },
});
