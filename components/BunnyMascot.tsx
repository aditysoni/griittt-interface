import React, { useEffect, useRef } from 'react';
import { StyleProp, View, ViewStyle } from 'react-native';
import Rive, { AutoBind, Fit, useRive, useRiveTrigger } from 'rive-react-native';

// GRITTT bunny, exported from Rive (grittt-bunny-wave-v9).
// The file's "Bunny" view model exposes emotion / energy / bodyShape numbers
// and a `wave` trigger. Tapping the bunny also waves, via the click listener
// built into the Rive file, so no extra touch handling is needed here.
const BUNNY_RIV = require('../assets/mascot/grittt-bunny-v9.riv');

// Artboard is 600 x 800.
const ASPECT = 600 / 800;

type Props = {
  height: number;
  /** Fire the wave as soon as the file has loaded. */
  waveOnLoad?: boolean;
  /** Called once the Rive file has loaded and the bunny is on screen. */
  onLoaded?: () => void;
  style?: StyleProp<ViewStyle>;
};

export function BunnyMascot({ height, waveOnLoad = false, onLoaded, style }: Props) {
  const [setRiveRef, riveRef] = useRive();
  const wave = useRiveTrigger(riveRef, 'wave');
  const loaded = useRef(false);

  // `wave` is only defined once the native view reports it has loaded.
  useEffect(() => {
    if (!wave || loaded.current) return;
    loaded.current = true;
    if (waveOnLoad) wave();
    onLoaded?.();
  }, [wave, waveOnLoad, onLoaded]);

  return (
    <View
      style={[{ height, width: height * ASPECT }, style]}
      accessible
      accessibilityRole="image"
      accessibilityLabel="GRITTT bunny waving"
    >
      <Rive
        ref={setRiveRef}
        source={BUNNY_RIV}
        artboardName="GRITTT Bunny"
        stateMachineName="State Machine 1"
        dataBinding={AutoBind(true)}
        fit={Fit.Contain}
        autoplay
        style={{ width: '100%', height: '100%' }}
      />
    </View>
  );
}
