// A user's picture, wherever it's shown: their animated avatar, their photo, or
// their initial on a colour picked from their name. Reads users.avatar_url
// (see server routes/avatars.ts for the formats).

import React, { useState } from 'react';
import { Text, View } from 'react-native';
import { Image } from 'expo-image';
import { absoluteUrl } from '../../lib/api';
import { AnimatedAvatar } from './AnimatedAvatar';
import { presetById } from './presets';

const INITIAL_COLORS = ['#F0873A', '#22A664', '#0A84FF', '#8E5CD9', '#E84A4A', '#F5A524', '#2BB3C0'];

export function Avatar({ url, name, size, animated = true, play }: {
  url: string | null | undefined;
  name?: string | null;
  size: number;
  /** Off for small copies in lists. */
  animated?: boolean;
  /** Bump to make an animated character do a short move. */
  play?: number;
}) {
  const [broken, setBroken] = useState<string | null>(null);

  if (url?.startsWith('preset:')) {
    const preset = presetById(url.slice('preset:'.length));
    if (preset) return <AnimatedAvatar preset={preset} size={size} animated={animated} play={play} />;
  } else if (url && broken !== url) {
    return (
      <Image
        source={{ uri: absoluteUrl(url) }}
        style={{ width: size, height: size, borderRadius: size / 2 }}
        contentFit="cover"
        transition={150}
        cachePolicy="memory-disk"
        onError={() => setBroken(url)}
        accessibilityLabel={name ? `${name}'s photo` : 'Profile photo'}
      />
    );
  }

  const n = (name ?? '').trim();
  const color = INITIAL_COLORS[[...n].reduce((a, c) => a + c.charCodeAt(0), 0) % INITIAL_COLORS.length];
  return (
    <View style={{ width: size, height: size, borderRadius: size / 2, backgroundColor: color + '33', alignItems: 'center', justifyContent: 'center' }}>
      <Text style={{ color, fontFamily: 'Inter_900Black', fontSize: size * 0.42 }}>{(n.charAt(0) || '?').toUpperCase()}</Text>
    </View>
  );
}
