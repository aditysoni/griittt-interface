// The built-in avatars: Grittt's own cast of cartoon people (bold flat shapes,
// big heads, simple faces). Each is drawn in code (AnimatedAvatar) from these
// few parameters, so the set is ours and costs nothing to ship. Ids are stored
// on the server as `preset:<id>` — never rename one; add new ids instead.

export type Hair = 'short' | 'spiky' | 'afro' | 'long' | 'bun' | 'ponytail' | 'buzz' | 'bob' | 'hightop' | 'hijab';
export type Mouth = 'smile' | 'grin' | 'smirk';
export type Top = 'tee' | 'hoodie';
export type Extra = 'glasses' | 'beard' | 'earrings' | 'band' | 'cap' | 'freckles';
export type Scene = 'sunrise' | 'park' | 'beach' | 'city' | 'study' | 'sakura' | 'mountains' | 'court' | 'yoga' | 'night' | 'track' | 'gym';

export type AvatarPreset = {
  id: string;
  label: string;
  bg: string;
  skin: string;
  hair: Hair;
  hairColor: string;
  top: Top;
  topColor: string;
  mouth: Mouth;
  extras?: Extra[];
  /** Sweatband, cap or hijab colour. */
  accent?: string;
  /** What's behind them. */
  scene: Scene;
  /** Iris colour; brown when left out. */
  eyeColor?: string;
};

export const AVATAR_PRESETS: AvatarPreset[] = [
  { id: 'arjun',  label: 'Arjun',  bg: '#FFE58A', skin: '#C68B59', hair: 'spiky',    hairColor: '#1E1A1A', top: 'tee',    topColor: '#E84A4A', mouth: 'grin',  extras: ['band'], accent: '#FFFFFF', scene: 'sunrise' },
  { id: 'priya',  label: 'Priya',  bg: '#BFF2DC', skin: '#B9785A', hair: 'long',     hairColor: '#1B1514', top: 'tee',    topColor: '#1FA6A0', mouth: 'smile', extras: ['earrings'], scene: 'park' },
  { id: 'kai',    label: 'Kai',    bg: '#BDE6FF', skin: '#F1C9A5', hair: 'spiky',    hairColor: '#E8B23A', top: 'hoodie', topColor: '#2F6FE4', mouth: 'grin',  extras: ['freckles'], scene: 'beach', eyeColor: '#3C7BD9' },
  { id: 'zara',   label: 'Zara',   bg: '#FFD0E1', skin: '#6B4128', hair: 'afro',     hairColor: '#2A1A12', top: 'tee',    topColor: '#F5B700', mouth: 'grin',  extras: ['earrings'], scene: 'city' },
  { id: 'ravi',   label: 'Ravi',   bg: '#E3D2FF', skin: '#A86B45', hair: 'short',    hairColor: '#17120F', top: 'tee',    topColor: '#27324A', mouth: 'smile', extras: ['glasses', 'beard'], scene: 'study' },
  { id: 'mei',    label: 'Mei',    bg: '#FFD3A8', skin: '#F3D2B3', hair: 'bob',      hairColor: '#141217', top: 'hoodie', topColor: '#F45B9A', mouth: 'smile', scene: 'sakura' },
  { id: 'noor',   label: 'Noor',   bg: '#C8F08F', skin: '#D9A77E', hair: 'hijab',    hairColor: '#1B1514', top: 'tee',    topColor: '#2E7D5B', mouth: 'grin',  accent: '#3FA96B', scene: 'mountains' },
  { id: 'leo',    label: 'Leo',    bg: '#B5ECEC', skin: '#E8B48A', hair: 'buzz',     hairColor: '#6B4A2E', top: 'tee',    topColor: '#22252A', mouth: 'smirk', extras: ['cap'], accent: '#E84A4A', scene: 'court', eyeColor: '#4B8B3B' },
  { id: 'ananya', label: 'Ananya', bg: '#E3D2FF', skin: '#C98E66', hair: 'bun',      hairColor: '#1E1716', top: 'tee',    topColor: '#FF8A3D', mouth: 'grin',  extras: ['band'], accent: '#8E5CD9', scene: 'yoga' },
  { id: 'sam',    label: 'Sam',    bg: '#FFE58A', skin: '#8D5A3B', hair: 'hightop',  hairColor: '#1A1210', top: 'hoodie', topColor: '#7C8796', mouth: 'smile', extras: ['glasses'], scene: 'night' },
  { id: 'isha',   label: 'Isha',   bg: '#BDE6FF', skin: '#E0AC80', hair: 'ponytail', hairColor: '#5A3420', top: 'tee',    topColor: '#58CC6B', mouth: 'grin', scene: 'track', eyeColor: '#7A5A2E' },
  { id: 'dev',    label: 'Dev',    bg: '#FFD0E1', skin: '#9C6644', hair: 'short',    hairColor: '#120E0C', top: 'hoodie', topColor: '#8C2F39', mouth: 'smirk', extras: ['beard', 'band'], accent: '#FFFFFF', scene: 'gym' },
];

export const presetById = (id: string) => AVATAR_PRESETS.find(p => p.id === id) ?? null;
