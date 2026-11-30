// TEMPORARY test screen for the bunny-watering scene (grittt-bunny-watering-v1.riv). Delete after checking.
// Open with grittt://garden-test
import React, { useEffect, useState } from 'react';
import { Pressable, Text, View, useWindowDimensions } from 'react-native';
import { useRouter } from 'expo-router';
import Rive, { AutoBind, Fit, useRive, useRiveNumber, useRiveTrigger } from 'rive-react-native';

const SCENE = require('../assets/garden/grittt-bunny-watering-v1.riv');

export default function GardenTest() {
  const router = useRouter();
  const { width } = useWindowDimensions();
  const [growth, setGrowthState] = useState(60);
  const [setRef, ref] = useRive();
  const [, setGrowth] = useRiveNumber(ref, 'growth');
  const water = useRiveTrigger(ref, 'water');
  useEffect(() => { if (ref) setGrowth(growth); }, [ref, growth, setGrowth]);

  const btn = (label: string, onPress: () => void, accent = false) => (
    <Pressable onPress={onPress} style={{ paddingVertical: 12, paddingHorizontal: 16, borderRadius: 12, backgroundColor: accent ? '#4FB3F0' : '#14110D' }}>
      <Text style={{ color: '#fff', fontWeight: '700' }}>{label}</Text>
    </Pressable>
  );

  return (
    <View style={{ flex: 1, backgroundColor: '#EDE8DC', paddingTop: 70, alignItems: 'center', gap: 12 }}>
      <Pressable onPress={() => router.back()} style={{ alignSelf: 'flex-start', marginLeft: 20 }}>
        <Text style={{ fontSize: 16 }}>← Back</Text>
      </Pressable>
      <Text style={{ fontSize: 18, fontWeight: '800' }}>Bunny watering · growth {growth}</Text>
      <View style={{ width: width - 24, height: (width - 24) * (500 / 580) }}>
        <Rive ref={setRef} source={SCENE} artboardName="BunnyWatering" stateMachineName="State Machine 1"
              dataBinding={AutoBind(true)} fit={Fit.Contain} autoplay style={{ width: '100%', height: '100%' }} />
      </View>
      {btn('💧  Water', () => water?.(), true)}
      <View style={{ flexDirection: 'row', gap: 8 }}>
        {btn('−10', () => setGrowthState(g => Math.max(0, g - 10)))}
        {btn('+10', () => setGrowthState(g => Math.min(100, g + 10)))}
        {btn('Water +10', () => { water?.(); setGrowthState(g => Math.min(100, g + 10)); })}
      </View>
      <View style={{ flexDirection: 'row', gap: 8 }}>
        {btn('0', () => setGrowthState(0))}
        {btn('25', () => setGrowthState(25))}
        {btn('50', () => setGrowthState(50))}
        {btn('75', () => setGrowthState(75))}
        {btn('100', () => setGrowthState(100))}
      </View>
    </View>
  );
}
