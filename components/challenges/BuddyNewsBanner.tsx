import React, { useCallback, useState } from 'react';
import { StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { useFocusEffect, useRouter } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import type { AppTheme } from '../ThemeContext';
import { BuddyNews, invites } from '../../lib/api';
import { useAuth } from '../../lib/auth';
import { track } from '../../lib/analytics';

const COPY: Record<BuddyNews['kind'], (n: BuddyNews) => { title: string; body: string; emoji: string }> = {
  nudge: n => ({ emoji: '👀', title: `${n.from} nudged you`, body: `On ${n.challengeTitle}. Don't break it today.` }),
  joined: n => ({ emoji: '🎉', title: `${n.from} joined your challenge`, body: `${n.challengeTitle} — you can see each other's progress now.` }),
  completed: n => ({ emoji: '🏆', title: `${n.from} finished ${n.challengeTitle}`, body: 'Your turn to bring it home.' }),
};

/**
 * Buddy news on home: nudges, a friend joining, a friend finishing. In-app for now
 * (shown on the next visit); a phone notification needs server push.
 */
export function BuddyNewsBanner({ theme }: { theme: AppTheme }) {
  const router = useRouter();
  const { token } = useAuth();
  const [news, setNews] = useState<BuddyNews[]>([]);

  useFocusEffect(useCallback(() => {
    if (!token) return;
    invites.news(token).then(setNews).catch(() => {});
  }, [token]));

  const top = news[0];
  if (!top || !token) return null;
  const c = COPY[top.kind](top);
  const more = news.length - 1;

  const markSeen = (ids: string[]) => {
    setNews(list => list.filter(x => !ids.includes(x.id)));
    invites.seen(token, ids).catch(() => {});
  };

  return (
    <View style={[st.card, { backgroundColor: theme.card, borderColor: theme.accent + '66' }]}>
      <Text style={st.emoji}>{c.emoji}</Text>
      <View style={{ flex: 1 }}>
        <Text style={[st.title, { color: theme.text }]}>{c.title}</Text>
        <Text style={[st.body, { color: theme.textSecondary }]}>{c.body}{more > 0 ? `  ·  +${more} more` : ''}</Text>
        <TouchableOpacity
          onPress={() => { track('buddy_news_opened', { kind: top.kind }); markSeen(news.map(n => n.id)); router.push('/(tabs)/challenges' as any); }}
          style={[st.cta, { backgroundColor: theme.inverse }]}>
          <Text style={[st.ctaText, { color: theme.inverseText }]}>{top.kind === 'nudge' ? "I'M ON IT" : 'SEE CHALLENGE'}</Text>
        </TouchableOpacity>
      </View>
      <TouchableOpacity onPress={() => markSeen([top.id])} hitSlop={10}>
        <Ionicons name="close" size={18} color={theme.textTertiary} />
      </TouchableOpacity>
    </View>
  );
}

const st = StyleSheet.create({
  card: { flexDirection: 'row', gap: 12, alignItems: 'flex-start', borderWidth: 1, borderRadius: 18, padding: 14, marginHorizontal: 16, marginBottom: 14 },
  emoji: { fontSize: 26 },
  title: { fontFamily: 'Inter_900Black', fontSize: 15 },
  body: { fontFamily: 'Inter_500Medium', fontSize: 13, lineHeight: 18, marginTop: 2 },
  cta: { alignSelf: 'flex-start', borderRadius: 10, paddingHorizontal: 14, paddingVertical: 8, marginTop: 10 },
  ctaText: { fontFamily: 'Inter_900Black', fontSize: 11, letterSpacing: 1.8 },
});
