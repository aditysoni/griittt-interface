import React, { useEffect, useState } from 'react';
import { ActivityIndicator, ScrollView, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { ChallengeCover } from '../../components/ChallengeCover';
import { useAuth } from '../../lib/auth';
import { invites, InvitePreview } from '../../lib/api';
import { track } from '../../lib/analytics';

/**
 * Opened by an invite link (grittt.online/c/CODE) — straight from WhatsApp when the
 * app is installed, or after sign-up / install when the invite was waiting.
 * Signed-out people never land here: the root layout keeps the code and sends them
 * to sign in first, then brings them back.
 */

const THEME_KEY: Record<string, string> = {
  physical: 'physical', fitness: 'physical', strength: 'physical', exercise: 'physical', sports: 'physical',
  health: 'health', food: 'health', nutrition: 'health', sleep: 'health', mental: 'health',
  career: 'career', productivity: 'career', learning: 'career', work: 'career', finance: 'career',
};

export default function InviteScreen() {
  const { code } = useLocalSearchParams<{ code: string }>();
  const router = useRouter();
  const { token } = useAuth();
  const [invite, setInvite] = useState<InvitePreview | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [state, setState] = useState<'idle' | 'joining' | 'joined'>('idle');
  const [already, setAlready] = useState(false);

  useEffect(() => {
    invites.preview(String(code))
      .then(p => { setInvite(p); track('invite_opened', { duration: p.challenge.durationDays }); })
      .catch(e => setError(e?.message ?? "This invite isn't valid"));
  }, [code]);

  const goChallenges = () => router.replace('/(tabs)/challenges' as any);

  async function join() {
    if (!token || !invite || state !== 'idle') return;
    setState('joining');
    try {
      const r = await invites.accept(token, invite.code);
      track('invite_accepted', { already_in: !r.joined, already_buddies: r.alreadyBuddies });
      setAlready(!r.joined);
      setState('joined');
    } catch (e: any) {
      setState('idle');
      setError(e?.response?.own ? "That's your own invite — send it to a friend." : e?.message ?? "Couldn't join. Try again.");
    }
  }

  const c = invite?.challenge;
  return (
    <SafeAreaView style={st.root} edges={['top', 'bottom']}>
      <View style={st.top}>
        <TouchableOpacity onPress={goChallenges} hitSlop={12}><Ionicons name="close" size={24} color="#F7F4EC" /></TouchableOpacity>
      </View>
      {!invite && !error && <View style={st.center}><ActivityIndicator color="#F7F4EC" /></View>}
      {error && !invite && (
        <View style={st.center}>
          <Text style={st.h1}>Invite not found</Text>
          <Text style={st.sub}>{error}. Ask your friend to send it again.</Text>
          <TouchableOpacity style={st.primary} onPress={goChallenges}><Text style={st.primaryText}>SEE CHALLENGES</Text></TouchableOpacity>
        </View>
      )}
      {invite && c && (
        <ScrollView contentContainerStyle={st.body}>
          <Text style={[st.eyebrow, { color: c.color }]}>{invite.inviter.toUpperCase()} INVITED YOU</Text>
          <Text style={st.h1}>{c.title}</Text>
          <ChallengeCover title={c.title} themeKey={THEME_KEY[c.domain] ?? 'lifestyle'} color={c.color}
            durationDays={c.durationDays} width={340} height={150} radius={18} />
          {state === 'joined' ? (
            <>
              <Text style={st.big}>{already ? "You're buddies now 🤝" : "You're in 🎉"}</Text>
              <Text style={st.sub}>
                {already
                  ? `You were already doing this one. Now you and ${invite.inviter} can see each other's progress.`
                  : `Day 1 starts today. You and ${invite.inviter} can see each other's progress — and nudge each other when it slips.`}
              </Text>
              <TouchableOpacity style={st.primary} onPress={goChallenges}><Text style={st.primaryText}>SEE OUR PROGRESS</Text></TouchableOpacity>
            </>
          ) : (
            <>
              {!!c.benefits.length && (
                <View style={{ gap: 6, marginTop: 4 }}>
                  {c.benefits.slice(0, 3).map(b => (
                    <View key={b} style={st.benefit}>
                      <View style={[st.dot, { backgroundColor: c.color }]} />
                      <Text style={st.benefitText}>{b}</Text>
                    </View>
                  ))}
                </View>
              )}
              <Text style={st.sub}>
                {c.durationDays} days, together. You'll see each other's progress, and can nudge each other when it slips.
              </Text>
              {!!error && <Text style={[st.sub, { color: '#E84A4A' }]}>{error}</Text>}
              <TouchableOpacity style={[st.primary, { opacity: state === 'joining' ? 0.6 : 1 }]} onPress={join} disabled={state === 'joining'}>
                <Text style={st.primaryText}>{state === 'joining' ? 'JOINING…' : `JOIN ${invite.inviter.toUpperCase()}`}</Text>
              </TouchableOpacity>
              <TouchableOpacity onPress={goChallenges} style={{ alignItems: 'center', paddingVertical: 14 }}>
                <Text style={st.link}>Not now</Text>
              </TouchableOpacity>
            </>
          )}
        </ScrollView>
      )}
    </SafeAreaView>
  );
}

const st = StyleSheet.create({
  root: { flex: 1, backgroundColor: '#0E0D0B' },
  top: { paddingHorizontal: 18, paddingVertical: 10, alignItems: 'flex-end' },
  center: { flex: 1, alignItems: 'center', justifyContent: 'center', padding: 28, gap: 10 },
  body: { padding: 24, gap: 14, alignItems: 'stretch' },
  eyebrow: { fontFamily: 'Inter_900Black', fontSize: 12, letterSpacing: 3 },
  h1: { fontFamily: 'Inter_900Black', fontSize: 32, color: '#F7F4EC', textTransform: 'uppercase', lineHeight: 36 },
  big: { fontFamily: 'BricolageGrotesque_800ExtraBold', fontSize: 26, color: '#F7F4EC', marginTop: 8 },
  sub: { fontFamily: 'Inter_500Medium', fontSize: 15, lineHeight: 22, color: 'rgba(247,244,236,0.7)' },
  benefit: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  dot: { width: 7, height: 7, borderRadius: 4 },
  benefitText: { fontFamily: 'Inter_600SemiBold', fontSize: 14, color: '#F7F4EC' },
  primary: { backgroundColor: '#F7F4EC', borderRadius: 14, paddingVertical: 16, alignItems: 'center', marginTop: 10 },
  primaryText: { fontFamily: 'Inter_900Black', fontSize: 13, letterSpacing: 2.5, color: '#0E0D0B' },
  link: { fontFamily: 'Inter_700Bold', fontSize: 14, color: 'rgba(247,244,236,0.6)' },
});
