// An animated avatar: one of Grittt's cartoon people, bobbing gently and
// blinking. Drawn with SVG from a preset's parameters (see presets.ts) and
// animated with Reanimated on the UI thread. Respects the system's Reduce Motion
// setting; `animated={false}` keeps small copies in lists still.
// Change `play` (e.g. a tap counter) to make the character do a short move:
// wave, jump, flip or spin, cycling with each tap.

import React, { useEffect, useId } from 'react';
import { View } from 'react-native';
import Animated, {
  cancelAnimation, Easing, useAnimatedProps, useAnimatedStyle, useReducedMotion, useSharedValue,
  withDelay, withRepeat, withSequence, withTiming,
} from 'react-native-reanimated';
import Svg, { Circle, ClipPath, Defs, Ellipse, G, Line, LinearGradient, Path, RadialGradient, Rect, Stop } from 'react-native-svg';
import type { AvatarPreset } from './presets';
import { drawScene } from './scenes';

const AnimatedRect = Animated.createAnimatedComponent(Rect);

/** Darken (amount < 0) or lighten (> 0) a #RRGGBB colour. */
export function shade(hex: string, amount: number) {
  const n = parseInt(hex.slice(1), 16);
  const mix = (c: number) => Math.round(amount < 0 ? c * (1 + amount) : c + (255 - c) * amount);
  const [r, g, b] = [(n >> 16) & 255, (n >> 8) & 255, n & 255].map(mix);
  return `#${((1 << 24) | (r << 16) | (g << 8) | b).toString(16).slice(1)}`;
}

/** Blend two #RRGGBB colours; t = 0 gives a, 1 gives b. */
function mix(a: string, b: string, t: number) {
  const x = parseInt(a.slice(1), 16), y = parseInt(b.slice(1), 16);
  const c = (sh: number) => Math.round(((x >> sh) & 255) * (1 - t) + ((y >> sh) & 255) * t);
  return `#${((1 << 24) | (c(16) << 16) | (c(8) << 8) | c(0)).toString(16).slice(1)}`;
}

/** A stable small number per preset, so a grid of avatars doesn't move in step. */
const offsetFor = (id: string) => [...id].reduce((a, c) => a + c.charCodeAt(0), 0) % 7;

export const MOVES = ['wave', 'jump', 'flip', 'spin'] as const;
export type Move = typeof MOVES[number];
export const moveFor = (id: string, play: number) => MOVES[(play - 1 + offsetFor(id)) % MOVES.length];

const INK = '#1E1A1A';

export function AnimatedAvatar({ preset, size, animated = true, play = 0, move: forcedMove, bare = false }: {
  preset: AvatarPreset; size: number; animated?: boolean;
  /** Bump to play a short move (wave, jump, flip, spin). 0 = none. */
  play?: number;
  /** Play this move instead of cycling through them. */
  move?: Move;
  /** No circle behind and no clipping: the character on its own, e.g. over the screen. */
  bare?: boolean;
}) {
  const reduceMotion = useReducedMotion();
  const live = animated && !reduceMotion;
  const bob = useSharedValue(0);
  const blink = useSharedValue(1);
  const clipId = `head${useId().replace(/[^a-zA-Z0-9]/g, '')}`;
  // The one-off moves.
  const jumpY = useSharedValue(0);
  const squash = useSharedValue(1);
  const flipX = useSharedValue(1);
  const spin = useSharedValue(0);
  const handY = useSharedValue(1);   // 1 = hidden below, 0 = raised
  const handRot = useSharedValue(0);
  const drift = useSharedValue(0);   // the scene's moving layer
  const scene = bare ? null : drawScene(preset.scene, clipId);
  const motion = scene?.motion ?? null;

  useEffect(() => {
    if (!play || reduceMotion) return;
    const move = forcedMove ?? moveFor(preset.id, play);
    const out = Easing.out(Easing.quad), inn = Easing.in(Easing.quad);
    if (move === 'jump') {
      squash.value = withSequence(withTiming(0.9, { duration: 90 }), withTiming(1.05, { duration: 140 }), withDelay(300, withTiming(0.92, { duration: 70 })), withTiming(1, { duration: 140 }));
      jumpY.value = withSequence(withDelay(90, withTiming(-0.2, { duration: 260, easing: out })), withTiming(0, { duration: 240, easing: inn }),
        withTiming(-0.05, { duration: 110, easing: out }), withTiming(0, { duration: 110, easing: inn }));
    } else if (move === 'flip') {
      flipX.value = withSequence(withTiming(-1, { duration: 260, easing: Easing.inOut(Easing.quad) }), withDelay(120, withTiming(1, { duration: 260, easing: Easing.inOut(Easing.quad) })));
    } else if (move === 'spin') {
      jumpY.value = withSequence(withTiming(-0.08, { duration: 300, easing: out }), withTiming(0, { duration: 300, easing: inn }));
      spin.value = withSequence(withTiming(360, { duration: 600, easing: Easing.inOut(Easing.cubic) }), withTiming(0, { duration: 0 }));
    } else {
      handY.value = withSequence(withTiming(0, { duration: 200, easing: out }), withDelay(760, withTiming(1, { duration: 220, easing: inn })));
      handRot.value = withSequence(withDelay(180, withTiming(-22, { duration: 140 })),
        withTiming(22, { duration: 170 }), withTiming(-22, { duration: 170 }), withTiming(22, { duration: 170 }), withTiming(0, { duration: 150 }));
    }
  }, [play, forcedMove]);

  useEffect(() => {
    if (!live) { bob.value = 0; blink.value = 1; return; }
    const o = offsetFor(preset.id);
    bob.value = withDelay(o * 120, withRepeat(withTiming(1, { duration: 1700 + o * 60, easing: Easing.inOut(Easing.sin) }), -1, true));
    blink.value = withRepeat(withSequence(
      withDelay(2600 + o * 350, withTiming(0.08, { duration: 80 })),
      withTiming(1, { duration: 120 }),
    ), -1, false);
    drift.value = 0;
    drift.value = motion === 'fall'
      ? withRepeat(withTiming(1, { duration: 6000, easing: Easing.linear }), -1, false)
      : withRepeat(withTiming(1, { duration: motion === 'twinkle' ? 1600 + o * 100 : 8000, easing: Easing.inOut(Easing.sin) }), -1, true);
    return () => { cancelAnimation(bob); cancelAnimation(blink); cancelAnimation(drift); };
  }, [live, preset.id]);

  const bodyStyle = useAnimatedStyle(() => ({
    transform: [
      { translateY: -size * 0.025 * bob.value + size * jumpY.value + size * 0.5 * (1 - squash.value) },
      { rotate: `${(bob.value - 0.5) * 4 + spin.value}deg` },
      { scaleX: flipX.value * (2 - squash.value) },
      { scaleY: squash.value },
    ],
  }));
  const handStyle = useAnimatedStyle(() => ({
    // Fades as it drops, so it never shows below the character when nothing clips it.
    opacity: 1 - handY.value,
    transform: [{ translateY: size * 0.6 * handY.value }, { rotate: `${handRot.value}deg` }],
  }));
  const lid = useAnimatedProps(() => ({ height: 7.4 * (1 - blink.value) }));
  const sceneStyle = useAnimatedStyle(() => {
    const d = drift.value;
    if (motion === 'twinkle') return { opacity: 0.35 + 0.65 * d };
    if (motion === 'fall') return { opacity: Math.sin(Math.PI * d), transform: [{ translateY: size * 0.16 * d }, { translateX: size * 0.05 * d }] };
    return { transform: [{ translateX: (d - 0.5) * size * 0.12 }] };
  });

  const p = preset;
  const u = clipId;
  const ex = new Set(p.extras ?? []);
  const hijab = p.hair === 'hijab';
  const accent = p.accent ?? '#E84A4A';
  const skinHi = shade(p.skin, 0.14);
  const skinLo = shade(p.skin, -0.2);
  const hairHi = shade(p.hairColor, 0.32);
  const hairLo = shade(p.hairColor, -0.3);
  const topHi = shade(p.topColor, 0.12);
  const topDark = shade(p.topColor, -0.24);
  const iris = p.eyeColor ?? '#5A3A24';
  const lip = mix(p.skin, '#B0404E', 0.5);
  const lipDark = shade(lip, -0.45);
  // Light hair (blond) gets darker brows so the face still reads.
  const brow = parseInt(p.hairColor.slice(1), 16) > 0x888888 ? shade(p.hairColor, -0.45) : hairLo;
  const SKIN = `url(#${u}skin)`, HAIR = `url(#${u}hair)`, TOP = `url(#${u}top)`;
  const faceCy = hijab ? 47 : 45, faceRx = hijab ? 16 : 19, faceRy = hijab ? 18.5 : 21;

  const eye = (cx: number) => (
    <G key={cx}>
      <Ellipse cx={cx} cy={47} rx={3.5} ry={2.9} fill="#FFFFFF" />
      <Circle cx={cx} cy={47.2} r={2.25} fill={iris} />
      <Circle cx={cx} cy={47.2} r={2.25} fill="none" stroke={shade(iris, -0.45)} strokeWidth={0.45} />
      <Circle cx={cx} cy={47.2} r={1.05} fill="#120C0A" />
      <Circle cx={cx + 0.85} cy={46.3} r={0.75} fill="#FFFFFF" />
      <Path d={`M${cx - 2.6} 49.7 Q${cx} 50.9 ${cx + 2.6} 49.7`} stroke={skinLo} strokeWidth={0.6} fill="none" opacity={0.7} />
      <AnimatedRect x={cx - 4.2} y={43.2} width={8.4} fill={SKIN} animatedProps={lid} />
      <Path d={`M${cx - 3.9} 46.8 Q${cx} 43 ${cx + 3.9} 46.8`} stroke={INK} strokeWidth={1.15} fill="none" strokeLinecap="round" />
      <Path d={cx < 50 ? `M${cx - 3.9} 46.8 L${cx - 5} 45.9` : `M${cx + 3.9} 46.8 L${cx + 5} 45.9`} stroke={INK} strokeWidth={0.9} strokeLinecap="round" />
    </G>
  );

  return (
    <View style={bare ? { width: size, height: size } : { width: size, height: size, borderRadius: size / 2, overflow: 'hidden', backgroundColor: p.bg }}>
      {scene && (
        <Svg width={size} height={size} viewBox="0 0 100 100" style={{ position: 'absolute' }}>{scene.back}</Svg>
      )}
      {scene?.moving && (
        <Animated.View pointerEvents="none" style={[{ position: 'absolute', width: size, height: size }, sceneStyle]}>
          <Svg width={size} height={size} viewBox="0 0 100 100">{scene.moving}</Svg>
        </Animated.View>
      )}
      <Animated.View style={[{ width: size, height: size }, bodyStyle]}>
        <Svg width={size} height={size} viewBox="0 0 100 100">
          <Defs>
            <ClipPath id={clipId}><Ellipse cx={50} cy={44} rx={21} ry={23} /></ClipPath>
            <ClipPath id={`${u}face`}><Ellipse cx={50} cy={faceCy} rx={faceRx} ry={faceRy} /></ClipPath>
            <RadialGradient id={`${u}skin`} cx={45} cy={40} r={26} gradientUnits="userSpaceOnUse">
              <Stop offset="0" stopColor={skinHi} />
              <Stop offset="0.65" stopColor={p.skin} />
              <Stop offset="1" stopColor={skinLo} />
            </RadialGradient>
            <LinearGradient id={`${u}hair`} x1="40" y1="12" x2="60" y2="70" gradientUnits="userSpaceOnUse">
              <Stop offset="0" stopColor={hairHi} />
              <Stop offset="0.45" stopColor={p.hairColor} />
              <Stop offset="1" stopColor={hairLo} />
            </LinearGradient>
            <LinearGradient id={`${u}top`} x1="30" y1="74" x2="70" y2="100" gradientUnits="userSpaceOnUse">
              <Stop offset="0" stopColor={topHi} />
              <Stop offset="1" stopColor={topDark} />
            </LinearGradient>
            <LinearGradient id={`${u}side`} x1="54" y1="0" x2="70" y2="0" gradientUnits="userSpaceOnUse">
              <Stop offset="0" stopColor={skinLo} stopOpacity={0} />
              <Stop offset="1" stopColor={skinLo} stopOpacity={0.55} />
            </LinearGradient>
            <RadialGradient id={`${u}blush`} cx="0.5" cy="0.5" r="0.5">
              <Stop offset="0" stopColor="#FF6F7F" stopOpacity={0.45} />
              <Stop offset="1" stopColor="#FF6F7F" stopOpacity={0} />
            </RadialGradient>
          </Defs>

          {/* ── Behind the head: long hair, buns, hoods, scarves ── */}
          {p.hair === 'long' && <>
            <Path d="M28 42 C27 22 40 16 50 16 C60 16 73 22 72 42 L75 80 C66 84 34 84 25 80 Z" fill={HAIR} />
            <Path d="M31 52 Q30 66 28.5 78 M69 52 Q70 66 71.5 78 M34 60 Q33.5 70 33 80" stroke={hairLo} strokeWidth={0.8} fill="none" opacity={0.8} />
          </>}
          {p.hair === 'bob' && <Path d="M27 44 C26 23 40 18 50 18 C60 18 74 23 73 44 L73 62 C66 65 34 65 27 62 Z" fill={HAIR} />}
          {p.hair === 'bun' && <>
            <Circle cx={50} cy={19} r={8.5} fill={HAIR} />
            <Path d="M44 17 Q50 13 56 17" stroke={hairHi} strokeWidth={1.2} fill="none" opacity={0.6} />
          </>}
          {p.hair === 'ponytail' && <>
            <Path d="M64 27 C80 28 84 50 77 66 C76 52 74 40 64 35 Z" fill={HAIR} />
            <Path d="M70 32 Q78 42 77 58" stroke={hairHi} strokeWidth={1} fill="none" opacity={0.5} />
          </>}
          {p.hair === 'hightop' && <Rect x={33} y={12} width={34} height={22} rx={8} fill={HAIR} />}
          {p.hair === 'afro' && <>
            <Circle cx={32} cy={37} r={10} fill={HAIR} /><Circle cx={68} cy={37} r={10} fill={HAIR} />
            <Circle cx={39} cy={26} r={11} fill={HAIR} /><Circle cx={61} cy={26} r={11} fill={HAIR} />
            <Circle cx={50} cy={21} r={12} fill={HAIR} /><Circle cx={50} cy={31} r={14} fill={HAIR} />
            {[[36, 22], [46, 15], [58, 18], [64, 28], [30, 33], [70, 40], [42, 28]].map(([x, y], i) => (
              <Circle key={i} cx={x} cy={y} r={2.2} fill={hairHi} opacity={0.25} />
            ))}
          </>}
          {p.top === 'hoodie' && <Path d="M27 86 C25 70 36 61 50 61 C64 61 75 70 73 86 Z" fill={topDark} />}
          {hijab && <Path d="M24 52 C22 27 36 17 50 17 C64 17 78 27 76 52 C76 66 70 76 60 82 L40 82 C30 76 24 66 24 52 Z" fill={accent} />}

          {/* ── Body ── */}
          <Rect x={43} y={58} width={14} height={20} fill={SKIN} />
          <Path d="M43 61 Q50 68 57 61 L57 58 L43 58 Z" fill={skinLo} opacity={0.8} />
          <Path d={bare
            ? 'M14 94 C14 83 28 76 43 75 L57 75 C72 76 86 83 86 94 Q86 100 80 100 L20 100 Q14 100 14 94 Z'
            : 'M11 100 C12 84 28 76 43 75 L57 75 C72 76 88 84 89 100 Z'} fill={TOP} />
          <Path d="M20 90 Q27 81 40 77.5" stroke="#FFFFFF" strokeWidth={1.6} fill="none" opacity={0.22} strokeLinecap="round" />
          {p.top === 'tee' && <>
            <Path d="M42 75 Q50 83 58 75 Z" fill={SKIN} />
            <Path d="M42 75 Q50 83 58 75" stroke={topDark} strokeWidth={2.4} fill="none" strokeLinecap="round" />
          </>}
          {p.top === 'hoodie' && <>
            <Path d="M41 75 Q50 81 59 75" stroke={topDark} strokeWidth={3} fill="none" strokeLinecap="round" />
            <Line x1={46} y1={79} x2={45} y2={90} stroke="#FFFFFF" strokeWidth={1.6} strokeLinecap="round" />
            <Line x1={54} y1={79} x2={55} y2={90} stroke="#FFFFFF" strokeWidth={1.6} strokeLinecap="round" />
            <Circle cx={45} cy={90.5} r={0.9} fill="#DDDDDD" /><Circle cx={55} cy={90.5} r={0.9} fill="#DDDDDD" />
          </>}

          {/* ── Head ── */}
          {!hijab && <>
            <Circle cx={31} cy={47} r={4.5} fill={SKIN} /><Circle cx={69} cy={47} r={4.5} fill={SKIN} />
            <Path d="M30 45 Q32.5 47 30.5 49.5" stroke={skinLo} strokeWidth={1.1} fill="none" strokeLinecap="round" />
            <Path d="M70 45 Q67.5 47 69.5 49.5" stroke={skinLo} strokeWidth={1.1} fill="none" strokeLinecap="round" />
          </>}
          <Ellipse cx={50} cy={faceCy} rx={faceRx} ry={faceRy} fill={SKIN} />
          {/* Soft light from the upper left: shade the right side and under the hairline. */}
          <G clipPath={`url(#${u}face)`}>
            <Rect x={50} y={20} width={22} height={50} fill={`url(#${u}side)`} />
            {!hijab && <Ellipse cx={50} cy={25} rx={22} ry={7} fill={skinLo} opacity={0.35} />}
            <Ellipse cx={50} cy={66} rx={14} ry={4} fill={skinLo} opacity={0.25} />
          </G>
          {ex.has('beard') && <>
            <Path d="M31 46 C31 62 40 69 50 69 C60 69 69 62 69 46 C67 55 62 60 56 61 Q50 59 44 61 C38 60 33 55 31 46 Z" fill={HAIR} />
            <Path d="M36 58 Q40 63 44 64 M64 58 Q60 63 56 64 M48 66 L48 67.5 M52 66 L52 67.5" stroke={hairHi} strokeWidth={0.6} fill="none" opacity={0.5} strokeLinecap="round" />
          </>}

          {/* ── Front hair ── */}
          {p.hair === 'short' && <Path d="M30.5 44 C29 27 39 21 51 21 C63 21 71 28 69.5 44 C67 35 61 30 52 30.5 C46 31 44 33 41 31 C36 33 32 37 30.5 44 Z" fill={HAIR} />}
          {p.hair === 'spiky' && <Path d="M31 43 L30 30 L36 32 L37 22 L44 27 L49 17 L54 26 L61 19 L63 29 L70 28 L69 43 C65 35 58 31 50 31 C42 31 35 35 31 43 Z" fill={HAIR} />}
          {p.hair === 'afro' && <Path d="M31 41 C33 31 42 29 50 30 C58 29 67 31 69 41 C63 36 57 35 50 35 C43 35 37 36 31 41 Z" fill={HAIR} />}
          {p.hair === 'long' && <Path d="M30.5 45 C29 27 40 20 51 21 C63 21 71 28 69.5 46 C66 36 59 30 49 31.5 C42 33 35 38 30.5 45 Z" fill={HAIR} />}
          {(p.hair === 'bun' || p.hair === 'ponytail') && <Path d="M30.5 43 C30 28 40 23 50 23 C60 23 70 28 69.5 43 C64 34 57 31 50 31 C43 31 36 34 30.5 43 Z" fill={HAIR} />}
          {(p.hair === 'buzz' || p.hair === 'hightop') && <Path d="M31.5 40 C31.5 27 40 23 50 23 C60 23 68.5 27 68.5 40 C63 33 57 31 50 31 C43 31 37 33 31.5 40 Z" fill={HAIR} />}
          {p.hair === 'bob' && <Path d="M30 40 C30 24 40 19.5 50 19.5 C60 19.5 70 24 70 40 C64 37 58 36 50 36.5 C42 36 36 37 30 40 Z" fill={HAIR} />}
          {/* Shine on the hair */}
          {!hijab && !ex.has('cap') && p.hair !== 'afro' && (
            <Path d={p.hair === 'bob' ? 'M36 26 Q44 21.5 54 22.5' : p.hair === 'hightop' ? 'M37 16 Q46 13.5 56 15' : 'M37 28 Q45 23.5 55 24.5'}
              stroke={hairHi} strokeWidth={1.8} fill="none" opacity={0.55} strokeLinecap="round" />
          )}
          {hijab && <>
            <Path d="M33 34 C40 27 60 27 67 34" stroke={shade(accent, -0.18)} strokeWidth={3} fill="none" strokeLinecap="round" />
            <Path d="M34 60 C38 70 62 70 66 60 C64 73 58 80 50 80 C42 80 36 73 34 60 Z" fill={accent} />
            <Path d="M28 40 Q27 56 34 66 M72 40 Q73 56 66 66" stroke={shade(accent, -0.2)} strokeWidth={1} fill="none" opacity={0.7} />
            <Path d="M34 26 Q42 21 52 21" stroke="#FFFFFF" strokeWidth={1.6} fill="none" opacity={0.25} strokeLinecap="round" />
          </>}

          {/* ── Headwear ── */}
          {ex.has('band') && <>
            <G clipPath={`url(#${clipId})`}><Rect x={0} y={31} width={100} height={5} fill={accent} /><Rect x={0} y={34.6} width={100} height={1.4} fill="#000000" opacity={0.12} /></G>
            <Path d="M67 32 L78 27 L76 37 Z" fill={accent} />
          </>}
          {ex.has('cap') && <>
            <Path d="M29.5 40 C29.5 24 40 19 50 19 C60 19 70.5 24 70.5 40 Z" fill={accent} />
            <Path d="M36 26 Q44 21.5 52 22" stroke="#FFFFFF" strokeWidth={1.6} fill="none" opacity={0.3} strokeLinecap="round" />
            <Path d="M28 39 C40 36.5 60 36.5 72 39 L75 43 C60 40.5 40 40.5 25 43 Z" fill={shade(accent, -0.25)} />
            <Circle cx={50} cy={20} r={1.6} fill={shade(accent, -0.25)} />
          </>}

          {/* ── Face ── */}
          <Path d="M38.8 42 Q42.8 39.2 46.8 41" stroke={brow} strokeWidth={2.1} fill="none" strokeLinecap="round" />
          <Path d="M53.2 41 Q57.2 39.2 61.2 42" stroke={brow} strokeWidth={2.1} fill="none" strokeLinecap="round" />
          {eye(43)}{eye(57)}
          {ex.has('glasses') && <>
            <Circle cx={43} cy={47} r={5.4} stroke={INK} strokeWidth={1.5} fill="#BFE3FF" fillOpacity={0.18} />
            <Circle cx={57} cy={47} r={5.4} stroke={INK} strokeWidth={1.5} fill="#BFE3FF" fillOpacity={0.18} />
            <Path d="M40 44.5 L42 43.2 M54 44.5 L56 43.2" stroke="#FFFFFF" strokeWidth={0.8} strokeLinecap="round" opacity={0.8} />
            <Line x1={48.4} y1={47} x2={51.6} y2={47} stroke={INK} strokeWidth={1.5} />
          </>}
          {/* Nose */}
          <Path d="M50.4 48.2 Q48.6 52.8 49.4 54.2" stroke={skinLo} strokeWidth={1.2} fill="none" strokeLinecap="round" />
          <Path d="M47.6 54.5 Q48.8 55.7 50 55.2 Q51.2 55.7 52.4 54.5" stroke={skinLo} strokeWidth={1.05} fill="none" strokeLinecap="round" />
          <Ellipse cx={51} cy={51.5} rx={0.7} ry={1.8} fill="#FFFFFF" opacity={0.22} />
          {/* Cheeks */}
          <Ellipse cx={38} cy={54} rx={4.2} ry={3} fill={`url(#${u}blush)`} />
          <Ellipse cx={62} cy={54} rx={4.2} ry={3} fill={`url(#${u}blush)`} />
          {ex.has('freckles') && <>
            <Circle cx={40} cy={52} r={0.6} fill={skinLo} /><Circle cx={42.2} cy={53.6} r={0.6} fill={skinLo} /><Circle cx={39.6} cy={54.4} r={0.5} fill={skinLo} />
            <Circle cx={57.8} cy={53.6} r={0.6} fill={skinLo} /><Circle cx={60} cy={52} r={0.6} fill={skinLo} /><Circle cx={60.4} cy={54.4} r={0.5} fill={skinLo} />
          </>}
          {/* Mouth */}
          {p.mouth === 'smile' && <>
            <Path d="M44.6 58.2 Q47.4 57.1 50 58 Q52.6 57.1 55.4 58.2 Q50 59.5 44.6 58.2 Z" fill={shade(lip, -0.12)} />
            <Path d="M45.2 58.6 Q50 63.2 54.8 58.6 Q50 60.3 45.2 58.6 Z" fill={lip} />
            <Path d="M44.6 58.3 Q50 60.5 55.4 58.3" stroke={lipDark} strokeWidth={0.8} fill="none" strokeLinecap="round" />
            <Ellipse cx={50} cy={60.9} rx={1.8} ry={0.45} fill="#FFFFFF" opacity={0.3} />
          </>}
          {p.mouth === 'smirk' && <>
            <Path d="M45 58.8 Q51 61.4 56 57" stroke={lipDark} strokeWidth={1.4} fill="none" strokeLinecap="round" />
            <Path d="M47 60 Q51.5 62.8 54.5 59.6 Q51 61 47 60 Z" fill={lip} />
          </>}
          {p.mouth === 'grin' && <>
            <Path d="M43.6 57.2 Q50 66.5 56.4 57.2 Q50 58.6 43.6 57.2 Z" fill="#4A1A22" />
            <Path d="M44.6 57.7 Q50 59.3 55.4 57.7 L54.8 59.3 Q50 60.5 45.2 59.3 Z" fill="#FFFFFF" />
            <Ellipse cx={50} cy={62.3} rx={3} ry={1.6} fill="#E86A78" />
            <Path d="M43.6 57.2 Q50 66.5 56.4 57.2" stroke={lip} strokeWidth={1.1} fill="none" strokeLinecap="round" />
            <Path d="M43.6 57.2 Q50 58.6 56.4 57.2" stroke={lipDark} strokeWidth={0.7} fill="none" strokeLinecap="round" />
          </>}
          {ex.has('earrings') && !hijab && <>
            <Circle cx={31} cy={53} r={1.6} fill="#F5C542" /><Circle cx={69} cy={53} r={1.6} fill="#F5C542" />
            <Circle cx={30.5} cy={52.5} r={0.5} fill="#FFFFFF" opacity={0.8} /><Circle cx={68.5} cy={52.5} r={0.5} fill="#FFFFFF" opacity={0.8} />
          </>}
        </Svg>
      </Animated.View>
      {/* The waving hand: hidden below the circle until a wave. */}
      <Animated.View pointerEvents="none" style={[{ position: 'absolute', left: size * 0.64, top: size * 0.4, width: size * 0.36, height: size * 0.6, transformOrigin: 'bottom center' }, handStyle]}>
        <Svg width="100%" height="100%" viewBox="0 0 36 60">
          <Path d="M11 60 L12 30 Q18 26 24 30 L25 60 Z" fill={p.topColor} />
          <Rect x={13} y={18} width={10} height={14} rx={4} fill={p.skin} />
          <Rect x={10} y={4} width={16} height={18} rx={7} fill={p.skin} />
          <Rect x={5} y={10} width={7} height={11} rx={3.5} fill={p.skin} transform="rotate(-25 8 15)" />
          <Path d="M14 6 L14 13 M18.5 5 L18.5 13 M23 6 L23 13" stroke={skinLo} strokeWidth={1.2} strokeLinecap="round" />
        </Svg>
      </Animated.View>
    </View>
  );
}
