import React, { useEffect, useRef } from 'react';
import { Pressable, StyleSheet, useWindowDimensions, View } from 'react-native';
import Rive, { AutoBind, Fit, useRive, useRiveNumber, useRiveTrigger } from 'rive-react-native';
import type { AppTheme } from './ThemeContext';
import { GaugeArc, gaugeArcBox } from './ScoreGauge';

// grittt-bunny-face-v2.riv, artboard "BunnyFace" (160 x 156), view model "BunnyFace":
//   carrotLength  number, percent. Above 70 the bunny wears the happy open smile.
//   look          trigger. The bunny looks down at the carrot (it also glances down on its own every ~7 s).
//
// grittt-carrot-v1.riv, artboard "Carrot" (200 x 70), view model "Carrot":
//   length        number, percent (1 unit = 1%), eased over 0.6 s.
const FACE_RIV = require('../assets/mascot/grittt-bunny-face-v2.riv');
const CARROT_RIV = require('../assets/mascot/grittt-carrot-v1.riv');

const clampScore = (value: number | null) => (value == null ? null : Math.max(0, Math.min(100, value)));

// ── Arc + bunny face ─────────────────────────────────────────────────────────
// `scale` 1 = the standard ArcGauge size. The centre of the bunny's head sits on the arc's centre.
export function BunnyGauge({ value, theme, scale = 1, onPressBunny, label = 'Food score' }: {
  value: number | null; theme: AppTheme; scale?: number; onPressBunny?: () => void; label?: string;
}) {
  const score = clampScore(value);
  const pct = score ?? 0;
  const arc = gaugeArcBox(scale);
  const faceH = arc.r * 1.73;
  const faceW = faceH * (160 / 156);

  const [setFaceRef, faceRef] = useRive();
  const [, setFaceCarrot] = useRiveNumber(faceRef, 'carrotLength');
  const look = useRiveTrigger(faceRef, 'look');

  // The face mirrors the score. When it changes (after the first value), the bunny looks down at the carrot.
  const lastPct = useRef<number | null>(null);
  useEffect(() => {
    if (!faceRef) return;
    setFaceCarrot(pct);
    if (lastPct.current != null && lastPct.current !== pct) look?.();
    lastPct.current = pct;
  }, [faceRef, pct, setFaceCarrot, look]);

  const a11y = score == null ? `${label}: no score recorded` : `${label} ${Math.round(score)} out of 100`;

  return (
    <View style={{ width: arc.width, height: arc.height }}>
      <GaugeArc score={score} theme={theme} scale={scale} />
      <Pressable
        onPress={onPressBunny}
        disabled={!onPressBunny}
        style={[s.face, { left: arc.cx - faceW / 2, top: arc.cy - faceH * (101.5 / 156), width: faceW, height: faceH }]}
        accessibilityRole={onPressBunny ? 'button' : 'image'}
        accessibilityLabel={onPressBunny ? `${a11y}. Opens bunny and carrots` : a11y}
      >
        <Rive
          ref={setFaceRef}
          source={FACE_RIV}
          artboardName="BunnyFace"
          stateMachineName="State Machine 1"
          dataBinding={AutoBind(true)}
          fit={Fit.Contain}
          autoplay
          style={{ width: '100%', height: '100%' }}
        />
      </Pressable>
    </View>
  );
}

// ── Growing carrot ───────────────────────────────────────────────────────────
// At 100% the whole carrot (leaves to tip, ~184 of the artboard's 200px) spans `screenShare` of the screen.
export function BunnyCarrot({ value, screenShare = 0.75 }: { value: number | null; screenShare?: number }) {
  const pct = clampScore(value) ?? 0;
  const { width: screenW } = useWindowDimensions();
  const w = (screenW * screenShare) / (184 / 200);
  const h = w * (70 / 200);

  const [setCarrotRef, carrotRef] = useRive();
  const [, setCarrotLength] = useRiveNumber(carrotRef, 'length');
  useEffect(() => { if (carrotRef) setCarrotLength(pct); }, [carrotRef, pct, setCarrotLength]);

  return (
    <View style={{ width: w, height: h, alignSelf: 'center' }} pointerEvents="none" importantForAccessibility="no-hide-descendants" accessibilityElementsHidden>
      <Rive
        ref={setCarrotRef}
        source={CARROT_RIV}
        artboardName="Carrot"
        stateMachineName="State Machine 1"
        dataBinding={AutoBind(true)}
        fit={Fit.Contain}
        autoplay
        style={{ width: '100%', height: '100%' }}
      />
    </View>
  );
}

const s = StyleSheet.create({
  face: { position: 'absolute' },
});
