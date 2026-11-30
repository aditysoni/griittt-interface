// Food Inventory, scene 1 (opened by tapping the bunny on the Food tab): the bunny walks, seen from behind, up to the
// FOOD INVENTORY door, pushes it open inwards and steps into the lit storeroom; then the shelves screen takes over.
// Rive file grittt-food-door, artboard FoodDoor (walk_in -> arrive -> open_door -> enter, 7.4 s).
// Tap anywhere to skip ahead. The back button sits above the scene (Rive draws over anything it overlaps).

import React, { useEffect, useRef } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useRouter } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import Rive, { AutoBind, Fit } from 'rive-react-native';

// TEMP: v1 (no door opening) until grittt-food-door-v2.riv is exported from the Rive editor; switch back to v2 then.
const FOOD_DOOR_RIV = require('../assets/food/grittt-food-door-v1.riv');
const WALL = '#140D08';     // matches the top of the scene
const SCENE_MS = 7600;      // the scene's length, plus a beat

export default function FoodInventoryScreen() {
  const router = useRouter();
  const done = useRef(false);
  const goIn = () => {
    if (done.current) return;
    done.current = true;
    router.replace('/food-inventory-shelves' as any);
  };
  useEffect(() => {
    const t = setTimeout(goIn, SCENE_MS);
    return () => clearTimeout(t);
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  return (
    <SafeAreaView edges={['top']} style={{ flex: 1, backgroundColor: WALL }}>
      <View style={s.header}>
        <Pressable onPress={() => { done.current = true; router.canGoBack() ? router.back() : router.replace('/(tabs)/fuel' as any); }}
                   style={s.back} accessibilityRole="button" accessibilityLabel="Go back">
          <Ionicons name="arrow-back" size={22} color="#F3E6D3" />
        </Pressable>
      </View>
      <Pressable style={{ flex: 1 }} onPress={goIn}
                 accessibilityRole="button" accessibilityLabel="The bunny opens the food inventory door. Tap to go in">
        <Rive source={FOOD_DOOR_RIV} artboardName="FoodDoor" stateMachineName="State Machine 1"
              dataBinding={AutoBind(true)} fit={Fit.Cover} autoplay style={{ flex: 1 }} />
      </Pressable>
    </SafeAreaView>
  );
}

const s = StyleSheet.create({
  header: { height: 52, justifyContent: 'center', paddingHorizontal: 16 },
  back:   { width: 44, height: 44, borderRadius: 22, alignItems: 'center', justifyContent: 'center', backgroundColor: 'rgba(255,255,255,0.08)' },
});
