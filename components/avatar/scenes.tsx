// What's behind each character: a small scene drawn in the same 100×100 box.
// `back` stays still; `moving` sits in its own layer that AnimatedAvatar drifts,
// twinkles or lets fall, as `motion` says. Ids are prefixed so several avatars
// on one screen don't share gradients.

import React from 'react';
import { Circle, Defs, Ellipse, G, Line, LinearGradient, Path, Polygon, Rect, Stop } from 'react-native-svg';
import type { Scene } from './presets';

export type SceneMotion = 'drift' | 'twinkle' | 'fall' | null;
type Drawn = { back: React.ReactNode; moving?: React.ReactNode; motion: SceneMotion };

const sky = (id: string, top: string, bottom: string) => (
  <Defs>
    <LinearGradient id={id} x1="0" y1="0" x2="0" y2="100" gradientUnits="userSpaceOnUse">
      <Stop offset="0" stopColor={top} />
      <Stop offset="1" stopColor={bottom} />
    </LinearGradient>
  </Defs>
);

const cloud = (x: number, y: number, s = 1, o = 0.95) => (
  <G opacity={o}>
    <Ellipse cx={x} cy={y} rx={9 * s} ry={4 * s} fill="#FFFFFF" />
    <Circle cx={x - 3 * s} cy={y - 2.5 * s} r={4 * s} fill="#FFFFFF" />
    <Circle cx={x + 3 * s} cy={y - 3.5 * s} r={5 * s} fill="#FFFFFF" />
  </G>
);

export function drawScene(scene: Scene, uid: string): Drawn {
  const g = `${uid}sky`;
  const fill = `url(#${g})`;
  switch (scene) {
    case 'sunrise': return {
      back: <>
        {sky(g, '#FF9F68', '#FFE39A')}
        <Rect width={100} height={100} fill={fill} />
        <Circle cx={50} cy={64} r={24} fill="#FFF2C2" opacity={0.55} />
        <Circle cx={50} cy={64} r={16} fill="#FFF6D8" />
        <Path d="M0 74 Q22 60 44 70 T100 66 L100 100 L0 100 Z" fill="#E0805A" />
        <Path d="M0 84 Q30 72 60 82 T100 80 L100 100 L0 100 Z" fill="#C5634A" />
      </>,
      moving: <>{cloud(18, 26, 0.8, 0.8)}{cloud(80, 18, 1, 0.75)}</>, motion: 'drift',
    };
    case 'park': return {
      back: <>
        {sky(g, '#8FD3FF', '#E2F6FF')}
        <Rect width={100} height={100} fill={fill} />
        <Rect x={13} y={52} width={3} height={22} fill="#7A5232" />
        <Circle cx={14.5} cy={46} r={11} fill="#4FAE5A" /><Circle cx={9} cy={52} r={7} fill="#46A050" /><Circle cx={20} cy={51} r={7} fill="#5BBD66" />
        <Rect x={84} y={50} width={3} height={24} fill="#7A5232" />
        <Circle cx={85.5} cy={44} r={12} fill="#5BBD66" /><Circle cx={92} cy={50} r={7} fill="#4FAE5A" />
        <Path d="M0 72 Q50 64 100 72 L100 100 L0 100 Z" fill="#7CCB6A" />
        <Path d="M0 80 Q50 74 100 80 L100 100 L0 100 Z" fill="#6ABA5A" />
      </>,
      moving: <>{cloud(30, 20, 0.9)}{cloud(74, 14, 0.7, 0.85)}</>, motion: 'drift',
    };
    case 'beach': return {
      back: <>
        {sky(g, '#6CC8F2', '#D4F1FF')}
        <Rect width={100} height={100} fill={fill} />
        <Circle cx={80} cy={22} r={9} fill="#FFE27A" /><Circle cx={80} cy={22} r={13} fill="#FFE27A" opacity={0.3} />
        <Rect y={60} width={100} height={18} fill="#2E9FD3" />
        <Path d="M4 66 q4 -2 8 0 t8 0 M60 70 q4 -2 8 0 t8 0 M30 74 q4 -2 8 0" stroke="#BDEBFF" strokeWidth={1} fill="none" strokeLinecap="round" />
        <Path d="M0 76 Q50 70 100 76 L100 100 L0 100 Z" fill="#F3D9A4" />
      </>,
      moving: <>{cloud(22, 22, 0.8)}{cloud(52, 12, 0.6, 0.8)}</>, motion: 'drift',
    };
    case 'city': return {
      back: <>
        {sky(g, '#5B4BC9', '#F59BBF')}
        <Rect width={100} height={100} fill={fill} />
        <Circle cx={74} cy={30} r={7} fill="#FFD9E6" opacity={0.85} />
        {[[2, 50, 12], [14, 40, 10], [24, 56, 9], [66, 44, 11], [77, 34, 10], [87, 52, 13]].map(([x, y, w], i) => (
          <G key={i}>
            <Rect x={x} y={y} width={w} height={100 - y} fill={i % 2 ? '#3A2C75' : '#45358A'} />
            {[0, 1, 2, 3, 4].map(r => [0, 1].map(c => (
              <Rect key={`${r}${c}`} x={x + 2 + c * (w / 2 - 1)} y={y + 4 + r * 7} width={2.4} height={3} fill="#FFD36B" opacity={(r + c + i) % 3 ? 0.9 : 0.25} />
            )))}
          </G>
        ))}
      </>,
      moving: <>{[[10, 12], [30, 22], [48, 8], [90, 16], [60, 20]].map(([x, y], i) => <Circle key={i} cx={x} cy={y} r={0.8} fill="#FFFFFF" />)}</>,
      motion: 'twinkle',
    };
    case 'study': return {
      back: <>
        <Rect width={100} height={100} fill="#EADFF7" />
        <Rect x={4} y={14} width={92} height={2.5} fill="#B08A64" />
        <Rect x={4} y={36} width={92} height={2.5} fill="#B08A64" />
        <Rect x={4} y={58} width={92} height={2.5} fill="#B08A64" />
        {[[6, 3, 10, '#E86A5A'], [10, 4, 12, '#4D8FE0'], [15, 3, 9, '#F2B441'], [19, 4, 11, '#5BBD8A'], [74, 4, 12, '#8E6BD9'], [79, 3, 10, '#E86A5A'], [83, 4, 11, '#4D8FE0'], [88, 3, 9, '#F2B441']].map(([x, w, h, c], i) => (
          <G key={i}>
            <Rect x={x as number} y={14 - (h as number)} width={w as number} height={h as number} fill={c as string} />
            <Rect x={x as number} y={36 - (h as number)} width={w as number} height={h as number} fill={c as string} opacity={0.85} />
          </G>
        ))}
        <Rect x={6} y={50} width={12} height={8} rx={1} fill="#7FB8E8" />
        <Rect x={80} y={48} width={14} height={10} rx={1} fill="#F0C987" />
      </>,
      moving: <Circle cx={88} cy={24} r={6} fill="#FFE9A8" opacity={0.6} />, motion: 'twinkle',
    };
    case 'sakura': return {
      back: <>
        {sky(g, '#FFCADF', '#FFF2F7')}
        <Rect width={100} height={100} fill={fill} />
        <Path d="M100 10 Q74 16 64 30 M80 16 Q78 24 84 30 M70 24 Q60 22 54 16" stroke="#8A5A44" strokeWidth={2.2} fill="none" strokeLinecap="round" />
        {[[64, 30], [84, 30], [54, 16], [72, 20], [92, 12], [60, 26], [78, 26]].map(([x, y], i) => (
          <G key={i}><Circle cx={x} cy={y} r={3.6} fill="#FF9EC2" /><Circle cx={x} cy={y} r={1.2} fill="#FFE1EC" /></G>
        ))}
        <Path d="M0 82 Q50 76 100 82 L100 100 L0 100 Z" fill="#F7B6CF" />
      </>,
      moving: <>{[[14, 10], [30, 24], [8, 40], [40, 8], [22, 52]].map(([x, y], i) => (
        <Ellipse key={i} cx={x} cy={y} rx={1.8} ry={1.1} fill="#FF8DB6" transform={`rotate(${i * 40} ${x} ${y})`} />
      ))}</>, motion: 'fall',
    };
    case 'mountains': return {
      back: <>
        {sky(g, '#A8E2FF', '#EEFAFF')}
        <Rect width={100} height={100} fill={fill} />
        <Polygon points="-6,78 26,34 58,78" fill="#8FA9C4" />
        <Polygon points="26,34 32,42 28,44 24,41 20,42" fill="#FFFFFF" />
        <Polygon points="40,80 74,28 108,80" fill="#7690AE" />
        <Polygon points="74,28 81,38 76,40 72,37 67,39" fill="#FFFFFF" />
        <Path d="M0 74 Q30 66 60 74 T100 72 L100 100 L0 100 Z" fill="#6DBE73" />
      </>,
      moving: <>{cloud(16, 18, 0.7)}{cloud(56, 14, 0.9, 0.9)}</>, motion: 'drift',
    };
    case 'court': return {
      back: <>
        <Rect width={100} height={100} fill="#BFE9EC" />
        <Rect y={70} width={100} height={30} fill="#E2A766" />
        <Path d="M0 78 L100 78 M0 88 L100 88" stroke="#C98C4E" strokeWidth={0.8} />
        <Rect x={68} y={14} width={26} height={18} rx={1.5} fill="#FFFFFF" stroke="#9AB" strokeWidth={0.8} />
        <Rect x={76} y={21} width={10} height={8} fill="none" stroke="#E84A4A" strokeWidth={1.2} />
        <Ellipse cx={81} cy={33} rx={6} ry={1.6} fill="none" stroke="#F27A2A" strokeWidth={1.6} />
        <Path d="M75.5 33.5 L78 42 M81 34.6 L81 42 M86.5 33.5 L84 42 M77 38 L85 38" stroke="#FFFFFF" strokeWidth={0.7} />
      </>,
      moving: <G><Circle cx={14} cy={30} r={5} fill="#F27A2A" /><Path d="M9 30 L19 30 M14 25 L14 35" stroke="#7A3510" strokeWidth={0.6} /></G>,
      motion: 'drift',
    };
    case 'yoga': return {
      back: <>
        <Rect width={100} height={100} fill="#F1E6FF" />
        <Rect x={60} y={10} width={30} height={34} rx={2} fill="#CFE9FF" stroke="#FFFFFF" strokeWidth={2} />
        <Line x1={75} y1={10} x2={75} y2={44} stroke="#FFFFFF" strokeWidth={1.5} />
        <Polygon points="60,44 90,44 100,100 40,100" fill="#FFFFFF" opacity={0.28} />
        <Rect x={8} y={56} width={14} height={14} rx={2} fill="#D9845A" />
        <Path d="M15 56 Q8 42 4 40 M15 56 Q14 40 16 34 M15 56 Q22 44 27 42" stroke="#4FAE5A" strokeWidth={3} fill="none" strokeLinecap="round" />
        <Rect y={84} width={100} height={16} fill="#DCC6F5" />
      </>,
      moving: <Circle cx={75} cy={26} r={5} fill="#FFF3B0" opacity={0.7} />, motion: 'twinkle',
    };
    case 'night': return {
      back: <>
        {sky(g, '#1B2550', '#45569A')}
        <Rect width={100} height={100} fill={fill} />
        <Circle cx={76} cy={24} r={9} fill="#FFF4C9" />
        <Circle cx={80} cy={21} r={8} fill="#24305F" />
        <Path d="M0 80 Q25 72 50 80 T100 78 L100 100 L0 100 Z" fill="#263264" />
      </>,
      moving: <>{[[12, 14], [26, 30], [40, 10], [58, 18], [90, 40], [18, 46], [64, 6], [8, 30]].map(([x, y], i) => (
        <Circle key={i} cx={x} cy={y} r={i % 3 ? 0.9 : 1.4} fill="#FFFFFF" />
      ))}</>, motion: 'twinkle',
    };
    case 'track': return {
      back: <>
        {sky(g, '#9ED8FF', '#E6F6FF')}
        <Rect width={100} height={100} fill={fill} />
        <Rect y={40} width={100} height={24} fill="#8C97A8" />
        {Array.from({ length: 30 }, (_, i) => (
          <Circle key={i} cx={(i % 15) * 7 + 2 + (i > 14 ? 3.5 : 0)} cy={i > 14 ? 55 : 47} r={2} fill={['#E86A5A', '#F2B441', '#4D8FE0', '#FFFFFF', '#5BBD8A'][i % 5]} />
        ))}
        <Path d="M0 64 L100 64 L100 100 L0 100 Z" fill="#D35A45" />
        <Path d="M0 72 Q50 66 100 72 M0 82 Q50 76 100 82 M0 92 Q50 86 100 92" stroke="#FFFFFF" strokeWidth={0.9} fill="none" />
      </>,
      moving: <>{cloud(20, 18, 0.7)}{cloud(76, 12, 0.6, 0.85)}</>, motion: 'drift',
    };
    case 'gym': return {
      back: <>
        <Rect width={100} height={100} fill="#DCE3EC" />
        <Rect x={4} y={36} width={92} height={2.5} rx={1} fill="#59626F" />
        {[[8, 'B'], [20, 'S'], [80, 'S'], [90, 'B']].map(([x, k]) => (
          <G key={x as number}>
            <Rect x={(x as number) - 4} y={k === 'B' ? 30 : 31.5} width={2.4} height={k === 'B' ? 9 : 6} rx={1} fill="#2D333B" />
            <Rect x={(x as number) - 1.6} y={33.6} width={3.6} height={1.6} fill="#8A939E" />
            <Rect x={(x as number) + 2} y={k === 'B' ? 30 : 31.5} width={2.4} height={k === 'B' ? 9 : 6} rx={1} fill="#2D333B" />
          </G>
        ))}
        <Circle cx={12} cy={16} r={7} fill="#2D333B" /><Circle cx={12} cy={16} r={2} fill="#8A939E" />
        <Circle cx={88} cy={16} r={7} fill="#E84A4A" /><Circle cx={88} cy={16} r={2} fill="#F4B5B5" />
        <Rect y={82} width={100} height={18} fill="#3B424C" />
      </>,
      moving: <Rect x={26} y={8} width={48} height={2} rx={1} fill="#FFFFFF" opacity={0.6} />, motion: 'twinkle',
    };
  }
}
