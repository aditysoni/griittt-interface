// Garden World preview (sample data): grittt://garden-world, optionally ?week=0..80&focus=all|garden|pond|gym.
import React from 'react';
import { useLocalSearchParams } from 'expo-router';
import { GardenWorld } from '../components/GardenWorld';

export default function GardenWorldScreen() {
  const { week, focus } = useLocalSearchParams<{ week?: string; focus?: string }>();
  const w = Number.parseInt(week ?? '', 10);
  return <GardenWorld initialWeeks={Number.isFinite(w) ? Math.max(0, Math.min(80, w)) : 23} initialFocus={focus} />;
}
