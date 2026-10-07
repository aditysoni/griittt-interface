import React from 'react';
import { Circle, Ellipse, G, Line, Path, Rect } from 'react-native-svg';

/**
 * Grittt's illustration kit: every drawing in the app — challenge covers,
 * badges, empty states, the coach — comes from here, so they all share one
 * hand: thick round strokes in INK, one accent fill in the context's colour,
 * on a near-black ground. Each glyph is drawn in a 100×100 box.
 */

export const INK = '#F7F4EC';
export const BG = '#0E0D0B';

/** Medal metals, for badge tiers. */
export const TIERS = {
  bronze: '#C9824A',
  silver: '#C7CBD1',
  gold:   '#E9B949',
  elite:  '#C6F432',
} as const;
export type Tier = keyof typeof TIERS;

export type GlyphName =
  | 'book' | 'glass' | 'journal' | 'phone' | 'burger' | 'egg' | 'shower'
  | 'runner' | 'dumbbell' | 'moon' | 'heart' | 'chart' | 'peak'
  | 'flame' | 'trophy' | 'star' | 'bolt' | 'crown' | 'shield' | 'whistle'
  | 'target' | 'calendar' | 'plate' | 'sparkle' | 'check' | 'mic' | 'sun' | 'apple';

/** Each glyph in a 100×100 box: thick round strokes in ink, one accent fill in `color`. */
export function GlyphArt({ name, color }: { name: GlyphName; color: string }) {
  const p = { stroke: INK, strokeWidth: 5, strokeLinecap: 'round' as const, strokeLinejoin: 'round' as const, fill: 'none' };
  switch (name) {
    case 'book':
      return (
        <G>
          <Path {...p} d="M50 30 C40 23 26 23 14 28 V76 C26 71 40 71 50 78 Z" fill={color} fillOpacity={0.35} />
          <Path {...p} d="M50 30 C60 23 74 23 86 28 V76 C74 71 60 71 50 78 Z" />
          <Line {...p} x1="60" y1="40" x2="76" y2="38" strokeWidth={3} />
          <Line {...p} x1="60" y1="50" x2="76" y2="48" strokeWidth={3} />
          <Line {...p} x1="60" y1="60" x2="72" y2="59" strokeWidth={3} />
        </G>
      );
    case 'glass':
      return (
        <G>
          <Path d="M38 38 H62 C61 48 57 53 50 53 C43 53 39 48 38 38 Z" fill={color} fillOpacity={0.6} stroke="none" />
          <Path {...p} d="M34 20 H66 C66 44 59 54 50 54 C41 54 34 44 34 20 Z" />
          <Line {...p} x1="50" y1="54" x2="50" y2="76" />
          <Line {...p} x1="38" y1="80" x2="62" y2="80" />
        </G>
      );
    case 'journal':
      return (
        <G>
          <Rect {...p} x="22" y="18" width="44" height="64" rx="5" fill={color} fillOpacity={0.3} />
          <Line {...p} x1="32" y1="18" x2="32" y2="82" strokeWidth={3} />
          <Line {...p} x1="40" y1="34" x2="58" y2="34" strokeWidth={3} />
          <Line {...p} x1="40" y1="44" x2="56" y2="44" strokeWidth={3} />
          <Path {...p} d="M58 74 L82 30 L88 34 L64 78 L56 82 Z" fill={BG} strokeWidth={4} />
        </G>
      );
    case 'phone':
      return (
        <G>
          <Rect {...p} x="32" y="14" width="36" height="72" rx="8" />
          <Rect x="38" y="24" width="24" height="46" rx="2" fill={color} fillOpacity={0.4} stroke="none" />
          <Line {...p} x1="46" y1="78" x2="54" y2="78" strokeWidth={4} />
        </G>
      );
    case 'burger':
      return (
        <G>
          <Path {...p} d="M22 46 C22 26 78 26 78 46 Z" fill={color} fillOpacity={0.45} />
          <Path {...p} d="M20 54 Q28 49 36 54 T52 54 T68 54 T82 54" strokeWidth={4} />
          <Rect {...p} x="22" y="58" width="56" height="9" rx="4.5" />
          <Path {...p} d="M24 72 H76 C76 80 72 82 66 82 H34 C28 82 24 80 24 72 Z" />
        </G>
      );
    case 'egg':
      return (
        <G>
          <Path {...p} d="M22 56 C16 38 34 22 50 26 C64 18 86 30 80 48 C90 62 74 82 56 76 C42 86 18 76 22 56 Z" />
          <Circle cx="52" cy="52" r="13" fill={color} stroke={INK} strokeWidth={4} />
        </G>
      );
    case 'shower':
      return (
        <G>
          <Path {...p} d="M26 14 H50 V24" />
          <Path {...p} d="M32 34 C32 24 68 24 68 34 Z" fill={color} fillOpacity={0.5} />
          {[[38, 46], [50, 48], [62, 46], [32, 62], [44, 64], [56, 64], [68, 62], [38, 80], [50, 82], [62, 80]].map(([x, y], i) => (
            <Line {...p} key={i} x1={x} y1={y} x2={x - 2} y2={y + 6} strokeWidth={4} />
          ))}
        </G>
      );
    case 'moon':
      return (
        <G>
          <Path {...p} d="M60 18 C38 20 26 42 34 62 C42 80 66 86 82 72 C62 74 46 58 48 40 C49 30 54 22 60 18 Z" fill={color} fillOpacity={0.45} />
          <Path d="M72 26 L74 32 L80 34 L74 36 L72 42 L70 36 L64 34 L70 32 Z" fill={INK} stroke="none" />
          <Circle cx="84" cy="50" r="2.5" fill={INK} />
        </G>
      );
    case 'dumbbell':
      return (
        <G>
          <Line {...p} x1="30" y1="50" x2="70" y2="50" strokeWidth={6} />
          <Rect {...p} x="16" y="32" width="12" height="36" rx="3" fill={color} fillOpacity={0.5} />
          <Rect {...p} x="72" y="32" width="12" height="36" rx="3" fill={color} fillOpacity={0.5} />
          <Line {...p} x1="10" y1="42" x2="10" y2="58" />
          <Line {...p} x1="90" y1="42" x2="90" y2="58" />
        </G>
      );
    case 'runner':
      return (
        <G>
          <Circle cx="58" cy="20" r="8" fill={color} stroke={INK} strokeWidth={4} />
          <Path {...p} d="M54 32 L44 56" strokeWidth={7} />
          <Path {...p} d="M50 38 L64 46 L72 40" />
          <Path {...p} d="M50 38 L36 42 L28 52" />
          <Path {...p} d="M44 56 L58 70 L54 86" strokeWidth={6} />
          <Path {...p} d="M44 56 L34 70 L18 70" strokeWidth={6} />
          <Line {...p} x1="74" y1="62" x2="90" y2="62" strokeWidth={3} strokeOpacity={0.6} />
          <Line {...p} x1="70" y1="74" x2="86" y2="74" strokeWidth={3} strokeOpacity={0.4} />
        </G>
      );
    case 'heart':
      return (
        <G>
          <Path {...p} d="M50 82 C20 62 12 46 18 34 C24 22 42 22 50 36 C58 22 76 22 82 34 C88 46 80 62 50 82 Z" fill={color} fillOpacity={0.35} />
          <Path {...p} d="M14 54 H34 L40 42 L48 66 L56 48 L60 54 H86" strokeWidth={4} />
        </G>
      );
    case 'chart':
      return (
        <G>
          <Rect {...p} x="18" y="60" width="14" height="22" rx="2" />
          <Rect {...p} x="40" y="46" width="14" height="36" rx="2" />
          <Rect {...p} x="62" y="30" width="14" height="52" rx="2" fill={color} fillOpacity={0.5} />
          <Path {...p} d="M18 42 L44 24 L56 32 L82 14" strokeWidth={4} />
          <Path {...p} d="M72 14 H82 V24" strokeWidth={4} />
        </G>
      );
    case 'flame':
      return (
        <G>
          <Path {...p} d="M50 12 C58 30 76 38 76 60 C76 76 64 88 50 88 C36 88 24 76 24 60 C24 46 34 40 38 28 C42 38 46 42 50 44 C50 32 48 22 50 12 Z" />
          <Path d="M50 52 C56 60 62 64 62 72 C62 79 56 84 50 84 C44 84 38 79 38 72 C38 64 46 62 50 52 Z" fill={color} />
        </G>
      );
    case 'trophy':
      return (
        <G>
          <Path {...p} d="M30 18 H70 V40 C70 54 60 62 50 62 C40 62 30 54 30 40 Z" fill={color} fillOpacity={0.45} />
          <Path {...p} d="M30 26 H20 C20 40 26 46 32 47" strokeWidth={4} />
          <Path {...p} d="M70 26 H80 C80 40 74 46 68 47" strokeWidth={4} />
          <Line {...p} x1="50" y1="62" x2="50" y2="74" />
          <Rect {...p} x="34" y="74" width="32" height="10" rx="3" />
        </G>
      );
    case 'star':
      return <Path {...p} d="M50.0 14.0 L59.4 39.1 L86.1 40.3 L65.2 56.9 L72.3 82.7 L50.0 68.0 L27.7 82.7 L34.8 56.9 L13.9 40.3 L40.6 39.1 Z" fill={color} fillOpacity={0.5} />;
    case 'bolt':
      return <Path {...p} d="M56 10 L26 56 H48 L42 90 L76 40 H54 Z" fill={color} fillOpacity={0.55} />;
    case 'crown':
      return (
        <G>
          <Path {...p} d="M16 72 L22 30 L38 48 L50 24 L62 48 L78 30 L84 72 Z" fill={color} fillOpacity={0.45} />
          <Line {...p} x1="16" y1="82" x2="84" y2="82" />
          <Circle cx="50" cy="60" r="5" fill={INK} />
        </G>
      );
    case 'shield':
      return (
        <G>
          <Path {...p} d="M50 12 L82 24 V48 C82 68 68 82 50 90 C32 82 18 68 18 48 V24 Z" fill={color} fillOpacity={0.35} />
          <Path {...p} d="M36 50 L46 60 L66 40" strokeWidth={6} />
        </G>
      );
    case 'whistle':
      return (
        <G>
          <Path {...p} d="M20 30 C24 18 40 14 50 22" strokeWidth={3} strokeOpacity={0.7} />
          <Circle {...p} cx="40" cy="60" r="22" fill={color} fillOpacity={0.5} />
          <Path {...p} d="M52 42 H84 V56 H58" />
          <Circle cx="40" cy="60" r="6" fill={INK} />
        </G>
      );
    case 'target':
      return (
        <G>
          <Circle {...p} cx="46" cy="54" r="34" />
          <Circle {...p} cx="46" cy="54" r="20" />
          <Circle cx="46" cy="54" r="8" fill={color} />
          <Line {...p} x1="46" y1="54" x2="84" y2="16" strokeWidth={4} />
          <Path {...p} d="M74 14 L86 14 L86 26" strokeWidth={4} />
        </G>
      );
    case 'calendar':
      return (
        <G>
          <Rect {...p} x="16" y="24" width="68" height="60" rx="6" />
          <Rect x="19" y="27" width="62" height="12" fill={color} fillOpacity={0.5} />
          <Line {...p} x1="34" y1="16" x2="34" y2="30" />
          <Line {...p} x1="66" y1="16" x2="66" y2="30" />
          <Path {...p} d="M36 62 L46 72 L66 52" strokeWidth={6} />
        </G>
      );
    case 'plate':
      return (
        <G>
          <Circle {...p} cx="50" cy="52" r="30" />
          <Circle cx="50" cy="52" r="18" fill={color} fillOpacity={0.4} />
          <Line {...p} x1="10" y1="26" x2="10" y2="80" strokeWidth={4} />
          <Path {...p} d="M4 24 V38 C4 42 16 42 16 38 V24" strokeWidth={3} />
          <Path {...p} d="M90 80 V24 C82 30 82 46 90 50" strokeWidth={4} />
        </G>
      );
    case 'sparkle':
      return (
        <G>
          <Path {...p} d="M46 14 C50 40 56 46 82 50 C56 54 50 60 46 86 C42 60 36 54 10 50 C36 46 42 40 46 14 Z" fill={color} fillOpacity={0.5} />
          <Path d="M78 10 L81 19 L90 22 L81 25 L78 34 L75 25 L66 22 L75 19 Z" fill={INK} />
        </G>
      );
    case 'check':
      return (
        <G>
          <Circle {...p} cx="50" cy="50" r="36" fill={color} fillOpacity={0.35} />
          <Path {...p} d="M32 50 L45 63 L69 39" strokeWidth={7} />
        </G>
      );
    case 'mic':
      return (
        <G>
          <Rect {...p} x="38" y="12" width="24" height="46" rx="12" fill={color} fillOpacity={0.45} />
          <Path {...p} d="M26 44 C26 72 74 72 74 44" />
          <Line {...p} x1="50" y1="68" x2="50" y2="82" />
          <Line {...p} x1="36" y1="86" x2="64" y2="86" />
        </G>
      );
    case 'sun':
      return (
        <G>
          <Circle {...p} cx="50" cy="50" r="16" fill={color} fillOpacity={0.55} />
          <Line {...p} x1="76.0" y1="50.0" x2="88.0" y2="50.0" strokeWidth={4} />
          <Line {...p} x1="68.4" y1="68.4" x2="76.9" y2="76.9" strokeWidth={4} />
          <Line {...p} x1="50.0" y1="76.0" x2="50.0" y2="88.0" strokeWidth={4} />
          <Line {...p} x1="31.6" y1="68.4" x2="23.1" y2="76.9" strokeWidth={4} />
          <Line {...p} x1="24.0" y1="50.0" x2="12.0" y2="50.0" strokeWidth={4} />
          <Line {...p} x1="31.6" y1="31.6" x2="23.1" y2="23.1" strokeWidth={4} />
          <Line {...p} x1="50.0" y1="24.0" x2="50.0" y2="12.0" strokeWidth={4} />
          <Line {...p} x1="68.4" y1="31.6" x2="76.9" y2="23.1" strokeWidth={4} />
        </G>
      );
    case 'apple':
      return (
        <G>
          <Path {...p} d="M50 34 C40 26 22 28 22 50 C22 70 36 84 46 82 C48 81 52 81 54 82 C64 84 78 70 78 50 C78 28 60 26 50 34 Z" fill={color} fillOpacity={0.45} />
          <Path {...p} d="M50 34 C50 26 52 20 56 14" strokeWidth={4} />
          <Path d="M55 24 C60 14 70 13 74 17 C70 24 61 27 55 24 Z" fill={INK} />
        </G>
      );
    case 'peak':
      return (
        <G>
          <Path {...p} d="M10 82 L40 34 L56 58 L66 44 L90 82 Z" fill={color} fillOpacity={0.35} />
          <Path {...p} d="M32 47 L40 40 L46 46" strokeWidth={3} />
          <Line {...p} x1="40" y1="34" x2="40" y2="12" strokeWidth={4} />
          <Path d="M40 12 H56 L52 18 L56 24 H40" fill={color} stroke={INK} strokeWidth={3} strokeLinejoin="round" />
          <Ellipse cx="50" cy="86" rx="40" ry="3" fill={INK} fillOpacity={0.15} />
        </G>
      );
    default:
      return null;
  }
}

