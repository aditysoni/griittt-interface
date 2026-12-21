import React, { forwardRef, useCallback, useRef, useState } from 'react';
import { Image, StyleSheet, Text, View } from 'react-native';
import type { ViewInstance } from 'react-native';
import Svg, { Circle, Defs, Line, LinearGradient, Rect, Stop } from 'react-native-svg';
import { BG, GlyphName, INK, Tier, TIERS } from './art/glyphs';
import { Medal } from './art/Medal';
import { ChallengeCover } from './ChallengeCover';
import { shareView, ShareFallback } from './shareImage';
import { track } from '../lib/analytics';

/**
 * The image people post: a dark 4:5 poster (360×450 pt, captured at 3× →
 * 1080×1350, Instagram's portrait size). Always dark, whatever the app theme —
 * it has to look the same in someone else's feed.
 *
 *  - challenge: the challenge's cover art + "I'm in" — an invite.
 *  - completed: a medal + "30 DAYS DONE" — a brag.
 *  - streak:    a medal + "45 DAY STREAK" — same brag, for streak milestones.
 */

export const SHARE_CARD_W = 360;
export const SHARE_CARD_H = 450;

export type ShareCardVariant = 'challenge' | 'completed' | 'streak';

export interface ShareCardProps {
  variant: ShareCardVariant;
  /** Headline, set in caps (e.g. the challenge title). */
  title: string;
  /** Accent colour — the challenge theme colour, or any brand accent. */
  color: string;
  /** Small label above the title. Defaults per variant ("30-DAY CHALLENGE", "CHALLENGE COMPLETE", "STREAK"). */
  kicker?: string;
  /** Line under the title. Defaults per variant. */
  subtitle?: string;
  /** Tiny label bottom-right, opposite the wordmark (e.g. a URL or handle). */
  footnote?: string;

  /** challenge variant: what ChallengeCover needs. */
  themeKey?: string;
  durationDays?: number;
  habitCategory?: string;

  /** completed / streak variants: the medal and the number beside it. */
  glyph?: GlyphName;
  tier?: Tier;
  bigNumber?: number | string;
  /** Unit under the big number. Defaults to "DAYS DONE" / "DAY STREAK". */
  bigNumberLabel?: string;

  /** Fires once the logo image has loaded, i.e. the card is safe to capture. */
  onReady?: () => void;
}

/** Medal tier by length of the run — longer runs earn rarer metal. */
export function tierForDays(days: number): Tier {
  if (days <= 7) return 'bronze';
  if (days <= 21) return 'silver';
  if (days <= 30) return 'gold';
  return 'elite';
}

const PAD = 20;
const HERO_W = SHARE_CARD_W - PAD * 2;
const HERO_H = 208;

export const ShareCard = forwardRef<ViewInstance, ShareCardProps>(function ShareCard(p, ref) {
  const days = p.durationDays ?? (typeof p.bigNumber === 'number' ? p.bigNumber : undefined);
  const kicker = p.kicker ?? (
    p.variant === 'challenge' ? `${days ?? ''}-DAY CHALLENGE`
    : p.variant === 'completed' ? 'CHALLENGE COMPLETE'
    : 'STREAK'
  );
  const subtitle = p.subtitle ?? (
    p.variant === 'challenge' ? "I'm in. Join me on Grittt."
    : p.variant === 'completed' ? 'Every day, start to finish. Your move.'
    : 'Showing up, every single day.'
  );

  return (
    // collapsable={false}: Android drops layout-only views, and captureRef needs a real one.
    <View ref={ref} collapsable={false} style={st.card}>
      {/* Ground: the accent bleeding up from the bottom, plus a hairline frame */}
      <Svg style={StyleSheet.absoluteFill} width={SHARE_CARD_W} height={SHARE_CARD_H}>
        <Defs>
          <LinearGradient id="share-ground" x1="0" y1="0" x2="0" y2="1">
            <Stop offset="0.35" stopColor={p.color} stopOpacity="0" />
            <Stop offset="1" stopColor={p.color} stopOpacity="0.22" />
          </LinearGradient>
        </Defs>
        <Rect x="0" y="0" width={SHARE_CARD_W} height={SHARE_CARD_H} fill={BG} />
        <Rect x="0" y="0" width={SHARE_CARD_W} height={SHARE_CARD_H} fill="url(#share-ground)" />
        <Rect x="8" y="8" width={SHARE_CARD_W - 16} height={SHARE_CARD_H - 16} rx="22"
          fill="none" stroke={INK} strokeOpacity={0.08} strokeWidth={1} />
      </Svg>

      {p.variant === 'challenge' ? (
        <ChallengeCover title={p.title} themeKey={p.themeKey ?? 'lifestyle'} color={p.color}
          durationDays={p.durationDays ?? 0} habitCategory={p.habitCategory}
          width={HERO_W} height={HERO_H} radius={18} />
      ) : (
        <MedalHero {...p} />
      )}

      {/* Spacers either side keep the text optically centred whether the title runs one line or two */}
      <View style={st.spacer} />
      <View style={st.kickerRow}>
        <View style={[st.kickerDot, { backgroundColor: p.color }]} />
        <Text style={[st.kicker, { color: p.color }]}>{kicker.toUpperCase()}</Text>
      </View>

      <Text style={st.title} numberOfLines={2} adjustsFontSizeToFit minimumFontScale={0.6}>
        {p.title.toUpperCase()}
      </Text>
      <Text style={st.subtitle} numberOfLines={2}>{subtitle}</Text>

      <View style={st.spacer} />

      <View style={st.footer}>
        <Image
          source={require('../assets/logo-g.png')}
          style={st.logo}
          onLoad={p.onReady}
          onError={p.onReady}
        />
        <Text style={st.wordmark}>GRITTT</Text>
        <View style={{ flex: 1 }} />
        {/* Where to get the app, so the image works on its own (stories, forwards). */}
        <Text style={st.footnote}>{(p.footnote ?? 'Get it on Google Play · grittt.online').toUpperCase()}</Text>
      </View>
    </View>
  );
});

/** Hero for completed / streak: the medal on rings, the number in the corner — echoes ChallengeCover. */
function MedalHero({ variant, color, glyph = 'trophy', tier, bigNumber, bigNumberLabel, durationDays }: ShareCardProps) {
  const n = bigNumber ?? durationDays ?? '';
  const metal = TIERS[tier ?? tierForDays(Number(n) || 0)];
  const unit = bigNumberLabel ?? (variant === 'streak' ? 'DAY STREAK' : 'DAYS DONE');
  const medalSize = 124;
  const cx = HERO_W - 96;
  const cy = HERO_H / 2;

  return (
    <View style={[st.hero, { width: HERO_W, height: HERO_H }]}>
      <Svg width={HERO_W} height={HERO_H}>
        <Defs>
          <LinearGradient id="share-hero" x1="0" y1="0" x2="1" y2="1">
            <Stop offset="0" stopColor={BG} stopOpacity="1" />
            <Stop offset="1" stopColor={color} stopOpacity="0.5" />
          </LinearGradient>
        </Defs>
        <Rect x="0" y="0" width={HERO_W} height={HERO_H} fill={BG} />
        <Rect x="0" y="0" width={HERO_W} height={HERO_H} fill="url(#share-hero)" />
        {[62, 88, 116, 148].map((r, i) => (
          <Circle key={r} cx={cx} cy={cy} r={r} stroke={metal} strokeWidth={1.5}
            strokeOpacity={0.4 - i * 0.08} fill="none" />
        ))}
        <Circle cx={cx} cy={cy} r={62} fill={metal} fillOpacity={0.12} />
        {Array.from({ length: 9 }, (_, i) => (
          <Line key={i} x1={i * 14 - 40} y1={HERO_H} x2={i * 14 + 10} y2={HERO_H - 50}
            stroke={INK} strokeOpacity={0.06} strokeWidth={1.5} />
        ))}
      </Svg>

      {/* Medal's hexagon centre is at y=48 of its 112-high box (≈0.48 × size): land it on the rings' centre */}
      <View style={[st.medal, { left: cx - medalSize / 2, top: cy - medalSize * 0.48 }]}>
        <Medal glyph={glyph} tier={tier ?? tierForDays(Number(n) || 0)} size={medalSize} id="share-card" />
      </View>

      <View style={st.heroLabel}>
        <Text style={st.heroNumber}>{n}</Text>
        <Text style={[st.heroUnit, { color: metal }]}>{unit}</Text>
      </View>
    </View>
  );
}

const nextFrame = () => new Promise<void>(r => requestAnimationFrame(() => r()));

/**
 * Everything a screen needs to share a poster:
 *
 *   const card = useShareCard();
 *   ...render {card.element} anywhere in the screen (it sits off-screen)...
 *   card.share({ variant: 'streak', title: '45 days straight', color, bigNumber: 45, glyph: 'flame' },
 *              { message: 'I just hit a 45-day streak on Grittt', title: 'My streak' });
 *
 * The card is only mounted on demand and re-keyed per share, so its logo's
 * onLoad tells us when it's fully drawn. Inside a <Modal>, render the element
 * inside the modal too — a modal is its own window.
 */
export function useShareCard() {
  const ref = useRef<ViewInstance>(null);
  const [card, setCard] = useState<(ShareCardProps & { nonce: number }) | null>(null);
  const ready = useRef<() => void>(() => {});
  const busy = useRef(false);

  const share = useCallback(async (props: ShareCardProps, fallback: ShareFallback) => {
    if (busy.current) return false;
    busy.current = true;
    try {
      // Capped wait: if the logo never reports in, share what's drawn anyway.
      const drawn = new Promise<void>(res => { ready.current = res; setTimeout(res, 1200); });
      setCard({ ...props, nonce: Date.now() });
      await drawn;
      await nextFrame();
      await nextFrame();
      const asImage = await shareView(ref, fallback);
      track('share_card_shared', { variant: props.variant, as_image: asImage });
      return asImage;
    } finally {
      busy.current = false;
    }
  }, []);

  const element = card ? (
    <View style={st.offscreen} pointerEvents="none">
      <ShareCard key={card.nonce} ref={ref} {...card} onReady={() => ready.current()} />
    </View>
  ) : null;

  return { share, element };
}

const st = StyleSheet.create({
  card: {
    width: SHARE_CARD_W, height: SHARE_CARD_H, padding: PAD, paddingBottom: 18,
    backgroundColor: BG, overflow: 'hidden',
  },
  spacer: { flex: 1, minHeight: 12 },
  offscreen: { position: 'absolute', left: -10000, top: 0, width: SHARE_CARD_W, height: SHARE_CARD_H },
  hero: { borderRadius: 18, overflow: 'hidden', backgroundColor: BG },
  medal: { position: 'absolute' },
  heroLabel: { position: 'absolute', left: 16, bottom: 12 },
  heroNumber: { color: INK, fontFamily: 'SpaceGrotesk_700Bold', fontSize: 64, lineHeight: 66, letterSpacing: -2 },
  heroUnit: { fontFamily: 'Inter_900Black', fontSize: 11, letterSpacing: 3 },
  kickerRow: { flexDirection: 'row', alignItems: 'center', gap: 7 },
  kickerDot: { width: 6, height: 6, borderRadius: 3 },
  kicker: { fontFamily: 'Inter_900Black', fontSize: 11, letterSpacing: 3 },
  title: {
    color: INK, fontFamily: 'Inter_900Black', fontSize: 34, lineHeight: 37,
    letterSpacing: -0.5, marginTop: 6,
  },
  subtitle: { color: INK, opacity: 0.68, fontFamily: 'Inter_500Medium', fontSize: 14, lineHeight: 20, marginTop: 6 },
  footer: {
    flexDirection: 'row', alignItems: 'center', gap: 9,
    borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: 'rgba(247,244,236,0.16)', paddingTop: 14,
  },
  logo: { width: 22, height: 22 },
  wordmark: { color: INK, fontFamily: 'Inter_900Black', fontSize: 15, letterSpacing: 4.5 },
  footnote: { color: INK, opacity: 0.5, fontFamily: 'Inter_700Bold', fontSize: 9, letterSpacing: 2 },
});
