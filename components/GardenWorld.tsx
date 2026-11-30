// Garden World - DUMMY PREVIEW on sample data (no API calls). A big isometric meadow ringed by forest:
//  - 80 garden beds, one per finished week, filled in order. A bed gets a flower when all 7 days that week were
//    above 70 (Fresh < 80 average, Blush 80+, Golden 90+), like the habit Month tab;
//  - a pond that unlocks after 3 months (13 finished weeks);
//  - an exercise yard whose 8 pieces of equipment unlock as workouts add up.
// Art + positions: assets/garden/world (made by grittt-workspace/assets/garden-world/build_art.py -> layout.json).
// Pan and pinch-zoom: a PanResponder moves a translate/scale "camera" over the world (the iOS ScrollView's native
// zoom blanked the content under Fabric). Zone labels sit outside the world and follow the camera, so they keep
// their size at any zoom.
// "Simulate time" in the bottom panel scrubs the sample progress from week 0 to 80.

import React, { memo, useEffect, useMemo, useRef, useState } from 'react';
import { Animated, Easing, Image, PanResponder, Pressable, StyleSheet, Text, View, useWindowDimensions } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { StatusBar } from 'expo-status-bar';
import { Ionicons } from '@expo/vector-icons';
import { useRouter } from 'expo-router';
import Svg, { Ellipse } from 'react-native-svg';
import LAYOUT from '../assets/garden/world/layout.json';

type Tier = 'fresh' | 'blush' | 'golden';
type BedState = 'locked' | 'missed' | 'growing' | 'planted' | Tier;
type Sel = { kind: 'plot'; k: number } | { kind: 'pond' } | { kind: 'gym'; n: number } | null;
type Rect = [number, number, number, number];
type IconName = keyof typeof Ionicons.glyphMap;

const BG = require('../assets/garden/world/world_bg.jpg');
const BED: Record<BedState, number> = {
  locked: require('../assets/garden/world/bed_locked.png'),
  missed: require('../assets/garden/world/bed_missed.png'),
  growing: require('../assets/garden/world/bed_growing.png'),
  planted: require('../assets/garden/world/bed_planted.png'),
  fresh: require('../assets/garden/world/bed_fresh.png'),
  blush: require('../assets/garden/world/bed_blush.png'),
  golden: require('../assets/garden/world/bed_golden.png'),
};
const RING_NOW = require('../assets/garden/world/ring_now.png');
const RING_SEL = require('../assets/garden/world/ring_sel.png');
const POND_OPEN = require('../assets/garden/world/pond_open.png');
const POND_LOCKED = require('../assets/garden/world/pond_locked.png');
const GYM_IMG: Record<string, number> = {
  dumbbells: require('../assets/garden/world/gym_dumbbells.png'),
  kettlebell: require('../assets/garden/world/gym_kettlebell.png'),
  bench: require('../assets/garden/world/gym_bench.png'),
  pullup: require('../assets/garden/world/gym_pullup.png'),
  bag: require('../assets/garden/world/gym_bag.png'),
  treadmill: require('../assets/garden/world/gym_treadmill.png'),
  rack: require('../assets/garden/world/gym_rack.png'),
  rower: require('../assets/garden/world/gym_rower.png'),
};

const { world: WORLD, tile: TILE, origin: ORIGIN, garden: GARDEN, bed: BEDBOX, plots: PLOTS, pond: POND, gym: GYM, labels: LABELS } = LAYOUT;
const FOCUS = LAYOUT.focus as unknown as Record<string, Rect>;
const TOTAL = PLOTS.length;          // 80 beds
const POND_AT = 13;                  // finished weeks (3 months)
const MAX_ZOOM = 2.4;
const PRESETS: Array<[number, string]> = [[0, 'Start'], [4, '1 mo'], [13, '3 mo'], [26, '6 mo'], [52, '1 yr'], [80, '80 wk']];
const TIER_NAME: Record<Tier, string> = { fresh: 'Fresh', blush: 'Blush', golden: 'Golden' };
const C = {
  forest: '#18361F', panel: 'rgba(13,25,12,0.92)', glass: 'rgba(13,25,12,0.66)', line: 'rgba(255,255,255,0.12)',
  cream: '#F6F0E1', muted: '#B5C1A8', lime: '#C6F03E', limeInk: '#1A2908',
};

// ---- sample data (deterministic, so every run looks the same)
function mulberry32(seed: number) {
  let a = seed;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
type SampleWeek = { logged: boolean; avg: number; daysAbove70: number; tier: Tier | null };
const SAMPLE: SampleWeek[] = Array.from({ length: TOTAL }, (_, k) => {
  const r = mulberry32(9301 + k * 7919);
  if (r() < 0.08) return { logged: false, avg: 0, daysAbove70: 0, tier: null };
  const avg = Math.round(60 + r() * 38);
  const daysAbove70 = avg >= 85 ? 7 : avg >= 72 ? (r() < 0.6 ? 7 : 6) : 2 + Math.floor(r() * 4);
  const tier: Tier | null = daysAbove70 < 7 ? null : avg >= 90 ? 'golden' : avg >= 80 ? 'blush' : 'fresh';
  return { logged: true, avg, daysAbove70, tier };
});
const workoutsAfter = (weeks: number) => Math.round(weeks * 2.3);

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
function weekLabel(k: number, done: number) {   // the simulated "now" is this real week
  const now = new Date();
  const start = new Date(now.getFullYear(), now.getMonth(), now.getDate() - ((now.getDay() + 6) % 7) + (k - done) * 7);
  const end = new Date(start.getFullYear(), start.getMonth(), start.getDate() + 6);
  const a = `${MONTHS[start.getMonth()]} ${start.getDate()}`;
  return start.getMonth() === end.getMonth() ? `${a} – ${end.getDate()}` : `${a} – ${MONTHS[end.getMonth()]} ${end.getDate()}`;
}
const plural = (n: number, word: string) => `${n} ${word}${n === 1 ? '' : 's'}`;
const timeText = (done: number) =>
  done < 5 ? `${plural(done, 'week')} in` : done >= 52 && done < 56 ? 'about a year in' : `about ${plural(Math.round(done / 4.35), 'month')} in`;

function bedState(k: number, done: number): BedState {
  if (k > done) return 'locked';
  if (k === done) return 'growing';
  const w = SAMPLE[k];
  return w.logged ? w.tier ?? 'planted' : 'missed';
}

// Which feature is under a tap at content point (x, y)?
function hitTest(x: number, y: number): Sel {
  const a = (x - ORIGIN.x) / (TILE.w / 2), b = (y - ORIGIN.y) / (TILE.h / 2);
  const col = Math.floor((a + b) / 2 - GARDEN.i0), row = Math.floor((b - a) / 2 - GARDEN.j0);
  if (col >= 0 && col < GARDEN.cols && row >= 0 && row < GARDEN.rows) return { kind: 'plot', k: row * GARDEN.cols + col };
  const dx = (x - POND.cx) / POND.rx, dy = (y - POND.cy) / POND.ry;
  if (dx * dx + dy * dy <= 1.15) return { kind: 'pond' };
  let best = -1, bestD = 32;
  GYM.items.forEach((it, n) => {
    const d = Math.hypot(x - it.x, y - (it.y - 12));
    if (d < bestD) { bestD = d; best = n; }
  });
  return best >= 0 ? { kind: 'gym', n: best } : null;
}

const bedBox = (p: { x: number; y: number }, s = 1) => ({
  left: p.x - BEDBOX.ax * s, top: p.y - BEDBOX.ay * s, width: BEDBOX.w * s, height: BEDBOX.h * s,
});

// ---- world pieces
function usePop(trigger: unknown, enabled: boolean) {
  const scale = useRef(new Animated.Value(1)).current;
  const first = useRef(true);
  useEffect(() => {
    if (first.current) { first.current = false; return; }
    if (!enabled) return;
    scale.setValue(0.6);
    Animated.spring(scale, { toValue: 1, friction: 4, tension: 150, useNativeDriver: true }).start();
  }, [trigger]); // eslint-disable-line react-hooks/exhaustive-deps
  return scale;
}

const Bed = memo(function Bed({ x, y, state }: { x: number; y: number; state: BedState }) {
  const scale = usePop(state, state !== 'locked' && state !== 'growing');
  return <Animated.Image source={BED[state]} style={[s.abs, bedBox({ x, y }), { transform: [{ scale }] }]} />;
});

const Pond = memo(function Pond({ open }: { open: boolean }) {
  const scale = usePop(open, open);
  return (
    <Animated.Image source={open ? POND_OPEN : POND_LOCKED}
      style={[s.abs, { left: POND.cx - POND.ax, top: POND.cy - POND.ay, width: POND.w, height: POND.h, transform: [{ scale }] }]} />
  );
});

const GymItem = memo(function GymItem({ id, x, y, unlocked }: { id: string; x: number; y: number; unlocked: boolean }) {
  const scale = usePop(unlocked, unlocked);
  return (
    <>
      {/* keyed by state: iOS keeps an image in template (system-blue) mode once tintColor has been removed */}
      <Animated.Image key={unlocked ? 'on' : 'off'} source={GYM_IMG[id]}
        style={[s.abs, { left: x - GYM.ax, top: y - GYM.ay, width: GYM.w, height: GYM.h, transform: [{ scale }] },
          !unlocked && { tintColor: '#13230F', opacity: 0.38 }]} />
      {!unlocked && (
        <View style={[s.lock, { left: x - 9, top: y - 33 }]}>
          <Ionicons name="lock-closed" size={10} color={C.cream} />
        </View>
      )}
    </>
  );
});

// A zone's name pill. It follows the camera and is held inside the visible band, so a zone that's off to the
// side keeps its pill at the edge, pointing the way. `half` is about half the pill's width.
function WorldLabel({ x, y, tx, ty, sc, icon, text, half, band }: {
  x: number; y: number; tx: Animated.Value; ty: Animated.Value; sc: Animated.Value; icon: IconName; text: string;
  half: number; band: { w: number; top: number; bottom: number };
}) {
  const keep = (v: Animated.AnimatedInterpolation<number> | Animated.AnimatedAddition<number>, lo: number, hi: number) =>
    v.interpolate({ inputRange: [lo, Math.max(lo + 1, hi)], outputRange: [lo, Math.max(lo + 1, hi)], extrapolate: 'clamp' });
  const cx = keep(Animated.add(Animated.multiply(sc, x), tx), half + 8, band.w - half - 8);
  const cy = keep(Animated.add(Animated.multiply(sc, y), ty), band.top + 20, band.bottom - 20);
  const translateX = Animated.add(cx, -110);
  const translateY = Animated.add(cy, -15);
  return (
    <Animated.View pointerEvents="none" style={[s.worldLabel, { transform: [{ translateX }, { translateY }] }]}>
      <View style={s.worldPill}>
        <Ionicons name={icon} size={12} color={C.lime} />
        <Text style={s.worldPillText}>{text}</Text>
      </View>
    </Animated.View>
  );
}

function Chip({ icon, label, onPress, a11y }: { icon: IconName; label: string; onPress: () => void; a11y: string }) {
  return (
    <Pressable onPress={onPress} style={s.chip} accessibilityRole="button" accessibilityLabel={a11y}>
      <Ionicons name={icon} size={14} color={C.lime} />
      <Text style={s.chipText}>{label}</Text>
    </Pressable>
  );
}

function RoundBtn({ icon, onPress, primary, label }: { icon: IconName; onPress: () => void; primary?: boolean; label: string }) {
  return (
    <Pressable onPress={onPress} style={[s.round, primary && s.roundPrimary]} hitSlop={4} accessibilityRole="button" accessibilityLabel={label}>
      <Ionicons name={icon} size={primary ? 24 : 20} color={primary ? C.limeInk : C.cream} />
    </Pressable>
  );
}

type Cam = { tx: number; ty: number; s: number };
type Touch = { pageX: number; pageY: number };
function touchInfo(touches: Touch[]) {
  if (touches.length >= 2) {
    const [a, b] = touches;
    return { n: 2, cx: (a.pageX + b.pageX) / 2, cy: (a.pageY + b.pageY) / 2, d: Math.max(10, Math.hypot(a.pageX - b.pageX, a.pageY - b.pageY)) };
  }
  const a = touches[0] ?? { pageX: 0, pageY: 0 };
  return { n: 1, cx: a.pageX, cy: a.pageY, d: 1 };
}

// ---- screen
export function GardenWorld({ initialWeeks = 23, initialFocus }: { initialWeeks?: number; initialFocus?: string }) {
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const { width: winW, height: winH } = useWindowDimensions();
  const [done, setDone] = useState(initialWeeks);
  const [playing, setPlaying] = useState(false);
  const [sel, setSel] = useState<Sel>(null);
  const [hud, setHud] = useState({ top: 0, bottom: 0 });
  const pulse = useRef(new Animated.Value(0)).current;

  // Camera: a content point p shows at (tx, ty) + s * p on screen.
  const tx = useRef(new Animated.Value(0)).current;
  const ty = useRef(new Animated.Value(0)).current;
  const sc = useRef(new Animated.Value(0.5)).current;
  const cam = useRef<Cam>({ tx: 0, ty: 0, s: 0.5 });
  const view = useRef({ w: winW, h: winH, top: 0, bottom: 0 });
  view.current = { w: winW, h: winH, top: hud.top, bottom: hud.bottom };
  const anim = useRef<Animated.CompositeAnimation | null>(null);
  const gesture = useRef({ n: 0, cx: 0, cy: 0, d: 1, tx: 0, ty: 0, s: 1 });
  const placed = useRef(false);

  const workouts = workoutsAfter(done);
  const pondOpen = done >= POND_AT;
  const gymCount = GYM.items.filter(it => it.at <= workouts).length;
  const flowers = useMemo(() => SAMPLE.slice(0, done).filter(w => w.tier).length, [done]);

  useEffect(() => {
    if (!playing) return;
    const t = setInterval(() => setDone(d => Math.min(TOTAL, d + 1)), 420);
    return () => clearInterval(t);
  }, [playing]);
  useEffect(() => { if (playing && done >= TOTAL) setPlaying(false); }, [playing, done]);

  useEffect(() => {
    const loop = Animated.loop(Animated.sequence([
      Animated.timing(pulse, { toValue: 1, duration: 850, useNativeDriver: true }),
      Animated.timing(pulse, { toValue: 0, duration: 850, useNativeDriver: true }),
    ]));
    loop.start();
    return () => loop.stop();
  }, [pulse]);

  useEffect(() => {
    const a = tx.addListener(({ value }) => { cam.current.tx = value; });
    const b = ty.addListener(({ value }) => { cam.current.ty = value; });
    const c = sc.addListener(({ value }) => { cam.current.s = value; });
    return () => { tx.removeListener(a); ty.removeListener(b); sc.removeListener(c); };
  }, [tx, ty, sc]);

  // Smallest zoom that still covers the band between the top bar and the bottom panel (no empty edges).
  const minScale = () => {
    const { w, h, top, bottom } = view.current;
    return Math.max(w / WORLD.w, (h - top - bottom) / WORLD.h);
  };
  // Keep the world over the band between the top bar and the bottom panel; centre it when it's smaller.
  // `rubber` lets a drag go a little past the edge, with resistance.
  const clampCam = (t: Cam, rubber = false): Cam => {
    const { w, h, top, bottom } = view.current;
    const s2 = Math.max(minScale(), Math.min(MAX_ZOOM, t.s));
    const ww = WORLD.w * s2, wh = WORLD.h * s2, band = h - top - bottom;
    const [x0, x1] = ww <= w ? [(w - ww) / 2, (w - ww) / 2] : [w - ww, 0];
    const [y0, y1] = wh <= band ? [top + (band - wh) / 2, top + (band - wh) / 2] : [h - bottom - wh, top];
    const fit = (v: number, lo: number, hi: number) =>
      rubber ? (v < lo ? lo - (lo - v) * 0.3 : v > hi ? hi + (v - hi) * 0.3 : v) : Math.min(hi, Math.max(lo, v));
    return { tx: fit(t.tx, x0, x1), ty: fit(t.ty, y0, y1), s: s2 };
  };
  const setCam = (t: Cam) => { tx.setValue(t.tx); ty.setValue(t.ty); sc.setValue(t.s); cam.current = { ...t }; };
  const animateCam = (t: Cam, duration = 380) => {
    anim.current?.stop();
    const easing = Easing.out(Easing.cubic);
    anim.current = Animated.parallel([
      Animated.timing(tx, { toValue: t.tx, duration, easing, useNativeDriver: false }),
      Animated.timing(ty, { toValue: t.ty, duration, easing, useNativeDriver: false }),
      Animated.timing(sc, { toValue: t.s, duration, easing, useNativeDriver: false }),
    ]);
    anim.current.start();
  };
  // Camera that fits content rect r into the visible band.
  const camFor = ([x, y, w, h]: Rect): Cam => {
    const { w: vw, h: vh, top, bottom } = view.current;
    const band = Math.max(200, vh - top - bottom);
    const s2 = Math.max(minScale(), Math.min(vw / w, band / h, MAX_ZOOM));
    return clampCam({ s: s2, tx: vw / 2 - s2 * (x + w / 2), ty: top + band / 2 - s2 * (y + h / 2) });
  };
  const zoomTo = (r: Rect) => animateCam(camFor(r));
  useEffect(() => {
    if (placed.current || !hud.top || !hud.bottom) return;
    placed.current = true;
    setCam(camFor(FOCUS[initialFocus ?? ''] ?? FOCUS.start));
  }, [hud]); // eslint-disable-line react-hooks/exhaustive-deps
  // A deep link to this screen while it's open changes the params, not the screen: follow them.
  const firstParams = useRef(true);
  useEffect(() => {
    if (firstParams.current) { firstParams.current = false; return; }
    setPlaying(false);
    setSel(null);
    setDone(initialWeeks);
    if (placed.current) zoomTo(FOCUS[initialFocus ?? ''] ?? FOCUS.start);
  }, [initialWeeks, initialFocus]); // eslint-disable-line react-hooks/exhaustive-deps
  const band = { w: winW, top: hud.top, bottom: winH - hud.bottom };

  // One finger pans, two fingers pinch-zoom around their midpoint. Taps fall through to the tap layer,
  // because the responder only takes over once a finger moves or a second finger lands.
  const rebase = (touches: Touch[]) => {
    anim.current?.stop();
    gesture.current = { ...touchInfo(touches), tx: cam.current.tx, ty: cam.current.ty, s: cam.current.s };
  };
  const responder = useRef(PanResponder.create({
    onStartShouldSetPanResponderCapture: e => e.nativeEvent.touches.length >= 2,
    onMoveShouldSetPanResponderCapture: (e, g) => e.nativeEvent.touches.length >= 2 || Math.abs(g.dx) > 6 || Math.abs(g.dy) > 6,
    onPanResponderGrant: e => rebase(e.nativeEvent.touches),
    onPanResponderMove: e => {
      const touches = e.nativeEvent.touches;
      const t = touchInfo(touches);
      const b = gesture.current;
      if (t.n !== b.n) { rebase(touches); return; }
      if (t.n === 2) {
        const s2 = Math.max(minScale(), Math.min(MAX_ZOOM, b.s * t.d / b.d));
        const px = (b.cx - b.tx) / b.s, py = (b.cy - b.ty) / b.s;   // content point under the starting midpoint
        setCam(clampCam({ s: s2, tx: t.cx - s2 * px, ty: t.cy - s2 * py }, true));
      } else {
        setCam(clampCam({ s: b.s, tx: b.tx + t.cx - b.cx, ty: b.ty + t.cy - b.cy }, true));
      }
    },
    onPanResponderRelease: (_e, g) => {
      const c = cam.current;
      animateCam(clampCam({ s: c.s, tx: c.tx + g.vx * 220, ty: c.ty + g.vy * 220 }), 420);
    },
    onPanResponderTerminate: () => animateCam(clampCam(cam.current)),
    onPanResponderTerminationRequest: () => false,
  })).current;

  const step = (d: number) => { setPlaying(false); setDone(v => Math.max(0, Math.min(TOTAL, v + d))); };
  const togglePlay = () => {
    if (!playing && done >= TOTAL) setDone(0);
    setPlaying(p => !p);
  };
  const goBack = () => (router.canGoBack() ? router.back() : router.replace('/(tabs)' as any));

  return (
    <View style={{ flex: 1, backgroundColor: C.forest }}>
      <StatusBar style="light" />
      <View style={StyleSheet.absoluteFill} {...responder.panHandlers}>
        <Animated.View style={[s.world, { transform: [{ translateX: tx }, { translateY: ty }, { scale: sc }] }]}>
          <Image source={BG} style={{ width: WORLD.w, height: WORLD.h }} />
          {PLOTS.map((p, k) => <Bed key={k} x={p.x} y={p.y} state={bedState(k, done)} />)}
          {done < TOTAL && (
            <Animated.Image source={RING_NOW}
              style={[s.abs, bedBox(PLOTS[done]), { opacity: pulse.interpolate({ inputRange: [0, 1], outputRange: [0.35, 1] }) }]} />
          )}
          <Pond open={pondOpen} />
          {GYM.items.map(it => <GymItem key={it.id} id={it.id} x={it.x} y={it.y} unlocked={it.at <= workouts} />)}
          {sel?.kind === 'plot' && <Image source={RING_SEL} style={[s.abs, bedBox(PLOTS[sel.k])]} />}
          {sel?.kind === 'gym' && <Image source={RING_SEL} style={[s.abs, bedBox(GYM.items[sel.n], 1.3)]} />}
          {sel?.kind === 'pond' && (
            <Svg style={[s.abs, { left: POND.cx - POND.rx - 8, top: POND.cy - POND.ry - 8 }]} width={POND.rx * 2 + 16} height={POND.ry * 2 + 16}>
              <Ellipse cx={POND.rx + 8} cy={POND.ry + 8} rx={POND.rx + 5} ry={POND.ry + 5} stroke="#FFFFFF" strokeWidth={2.5} fill="none" />
            </Svg>
          )}
          <Pressable style={StyleSheet.absoluteFill} accessible={false}
            onPress={e => setSel(hitTest(e.nativeEvent.locationX, e.nativeEvent.locationY))} />
        </Animated.View>
      </View>

      {hud.top > 0 && (
        <View pointerEvents="none" style={StyleSheet.absoluteFill}>
          <WorldLabel x={LABELS.garden.x} y={LABELS.garden.y} tx={tx} ty={ty} sc={sc} band={band} half={62} icon="leaf"
            text={`Gardens · ${done}/${TOTAL}`} />
          <WorldLabel x={LABELS.pond.x} y={LABELS.pond.y} tx={tx} ty={ty} sc={sc} band={band} half={pondOpen ? 34 : 62}
            icon={pondOpen ? 'water' : 'lock-closed'} text={pondOpen ? 'Pond' : 'Pond · at 3 months'} />
          <WorldLabel x={LABELS.gym.x} y={LABELS.gym.y} tx={tx} ty={ty} sc={sc} band={band} half={42} icon="barbell"
            text={`Gym · ${gymCount}/8`} />
        </View>
      )}

      <View style={[s.top, { paddingTop: insets.top + 4 }]} onLayout={e => { const h = e.nativeEvent.layout.height; setHud(v => (v.top === h ? v : { ...v, top: h })); }}>
        <View style={s.topRow}>
          <Pressable onPress={goBack} style={s.iconBtn} accessibilityRole="button" accessibilityLabel="Go back">
            <Ionicons name="arrow-back" size={22} color={C.cream} />
          </Pressable>
          <View style={{ flex: 1, marginLeft: 12 }}>
            <Text style={s.title}>Garden World</Text>
            <Text style={s.subtitle}>Preview with sample data</Text>
          </View>
          <Pressable onPress={() => zoomTo(FOCUS.all)} style={s.iconBtn} accessibilityRole="button" accessibilityLabel="Show the whole world">
            <Ionicons name="scan-outline" size={20} color={C.cream} />
          </Pressable>
        </View>
        <View style={s.chips}>
          <Chip icon="leaf" label={`${done}/${TOTAL}`} a11y={`${done} of ${TOTAL} gardens. Show the gardens`} onPress={() => zoomTo(FOCUS.garden)} />
          <Chip icon="flower" label={`${flowers}`} a11y={`${plural(flowers, 'flower')}. Show the gardens`} onPress={() => zoomTo(FOCUS.garden)} />
          <Chip icon={pondOpen ? 'water' : 'lock-closed'} label="Pond" a11y={`Pond ${pondOpen ? 'unlocked' : 'locked'}. Show the pond`} onPress={() => zoomTo(FOCUS.pond)} />
          <Chip icon="barbell" label={`${gymCount}/8`} a11y={`${gymCount} of 8 gym items. Show the gym`} onPress={() => zoomTo(FOCUS.gym)} />
        </View>
      </View>

      <View style={[s.panel, { paddingBottom: insets.bottom + 12 }]} onLayout={e => { const h = e.nativeEvent.layout.height; setHud(v => (v.bottom === h ? v : { ...v, bottom: h })); }}>
        {sel ? <Details sel={sel} done={done} workouts={workouts} onClose={() => setSel(null)} /> : (
          <>
            <View style={s.ctrlRow}>
              <View style={{ flex: 1 }}>
                <Text style={s.kicker}>SIMULATE TIME</Text>
                <Text style={s.weekText}>{done >= TOTAL ? 'All 80 weeks' : `Week ${done + 1}`}</Text>
                <Text style={s.weekSub}>{timeText(done)} · {plural(workouts, 'workout')}</Text>
              </View>
              <RoundBtn icon="remove" label="Back one week" onPress={() => step(-1)} />
              <RoundBtn icon={playing ? 'pause' : 'play'} label={playing ? 'Pause' : 'Play'} primary onPress={togglePlay} />
              <RoundBtn icon="add" label="Forward one week" onPress={() => step(1)} />
            </View>
            <View style={s.presets}>
              {PRESETS.map(([w, label]) => (
                <Pressable key={w} onPress={() => { setPlaying(false); setDone(w); }} style={[s.preset, done === w && s.presetOn]}
                  accessibilityRole="button" accessibilityState={{ selected: done === w }} accessibilityLabel={`Jump to ${label}`}>
                  <Text style={[s.presetText, done === w && s.presetTextOn]}>{label}</Text>
                </Pressable>
              ))}
            </View>
          </>
        )}
      </View>
    </View>
  );
}

function Details({ sel, done, workouts, onClose }: { sel: NonNullable<Sel>; done: number; workouts: number; onClose: () => void }) {
  let icon: IconName = 'leaf', title = '', body = '', note = '';
  if (sel.kind === 'plot') {
    const k = sel.k, w = SAMPLE[k];
    title = `Week ${k + 1}`;
    if (k < done) {
      title += ` · ${weekLabel(k, done)}`;
      if (!w.logged) { icon = 'leaf-outline'; body = 'No logs that week'; note = 'The bed stays empty.'; }
      else if (w.tier) { icon = 'flower'; body = `${TIER_NAME[w.tier]} flower · average ${w.avg}`; note = 'All 7 days were above 70.'; }
      else { icon = 'leaf'; body = `Planted · average ${w.avg}`; note = `${w.daysAbove70} of 7 days above 70. A flower needs all 7.`; }
    } else if (k === done) {
      icon = 'sparkles'; title += ' · this week'; body = 'Growing'; note = 'Finish the week to plant this bed.';
    } else {
      icon = 'lock-closed'; body = 'Not planted yet'; note = `Opens in ${plural(k - done, 'week')}.`;
    }
  } else if (sel.kind === 'pond') {
    icon = done >= POND_AT ? 'water' : 'lock-closed';
    title = 'Pond';
    body = done >= POND_AT ? 'Unlocked' : 'Locked';
    note = done >= POND_AT ? 'Earned after 3 months (13 weeks).' : `Unlocks after 3 months · ${plural(POND_AT - done, 'more week')}.`;
  } else {
    const it = GYM.items[sel.n];
    icon = it.at <= workouts ? 'barbell' : 'lock-closed';
    title = it.label;
    body = it.at <= workouts ? 'Unlocked' : 'Locked';
    note = it.at <= workouts ? `Earned at ${it.at} workouts.` : `${plural(it.at - workouts, 'more workout')} (${workouts} so far).`;
  }
  return (
    <View style={s.details}>
      <View style={s.detailsIcon}><Ionicons name={icon} size={20} color={C.lime} /></View>
      <View style={{ flex: 1 }}>
        <Text style={s.detailsTitle}>{title}</Text>
        <Text style={s.detailsBody}>{body}</Text>
        <Text style={s.detailsNote}>{note}</Text>
      </View>
      <Pressable onPress={onClose} style={s.iconBtn} accessibilityRole="button" accessibilityLabel="Close details">
        <Ionicons name="close" size={20} color={C.cream} />
      </Pressable>
    </View>
  );
}

const s = StyleSheet.create({
  abs: { position: 'absolute' },
  world: { position: 'absolute', left: 0, top: 0, width: WORLD.w, height: WORLD.h, transformOrigin: [0, 0, 0] },
  lock: { position: 'absolute', width: 18, height: 18, borderRadius: 9, backgroundColor: 'rgba(13,25,12,0.8)', alignItems: 'center', justifyContent: 'center' },
  worldLabel: { position: 'absolute', left: 0, top: 0, width: 220, alignItems: 'center' },
  worldPill: { flexDirection: 'row', alignItems: 'center', gap: 5, paddingHorizontal: 10, paddingVertical: 5, borderRadius: 999, backgroundColor: C.glass, borderWidth: StyleSheet.hairlineWidth, borderColor: C.line },
  worldPillText: { color: C.cream, fontSize: 12, fontFamily: 'Inter_700Bold' },

  top: { position: 'absolute', left: 0, right: 0, top: 0, paddingHorizontal: 16, paddingBottom: 12, backgroundColor: C.glass, borderBottomLeftRadius: 22, borderBottomRightRadius: 22 },
  topRow: { flexDirection: 'row', alignItems: 'center' },
  iconBtn: { width: 44, height: 44, borderRadius: 22, alignItems: 'center', justifyContent: 'center', backgroundColor: 'rgba(255,255,255,0.1)' },
  title: { color: C.cream, fontSize: 20, fontFamily: 'Inter_800ExtraBold' },
  subtitle: { color: C.muted, fontSize: 12, fontFamily: 'Inter_500Medium', marginTop: 1 },
  chips: { flexDirection: 'row', gap: 8, marginTop: 10 },
  chip: { flex: 1, minHeight: 36, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 5, borderRadius: 12, backgroundColor: 'rgba(255,255,255,0.09)' },
  chipText: { color: C.cream, fontSize: 13, fontFamily: 'Inter_700Bold' },

  panel: { position: 'absolute', left: 0, right: 0, bottom: 0, minHeight: 150, paddingHorizontal: 16, paddingTop: 14, backgroundColor: C.panel, borderTopLeftRadius: 22, borderTopRightRadius: 22 },
  ctrlRow: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  kicker: { color: C.muted, fontSize: 11, letterSpacing: 1.2, fontFamily: 'Inter_700Bold' },
  weekText: { color: C.cream, fontSize: 22, fontFamily: 'Inter_800ExtraBold', marginTop: 2 },
  weekSub: { color: C.muted, fontSize: 12, fontFamily: 'Inter_500Medium', marginTop: 1 },
  round: { width: 44, height: 44, borderRadius: 22, alignItems: 'center', justifyContent: 'center', backgroundColor: 'rgba(255,255,255,0.1)' },
  roundPrimary: { width: 52, height: 52, borderRadius: 26, backgroundColor: C.lime },
  presets: { flexDirection: 'row', gap: 6, marginTop: 14 },
  preset: { flex: 1, minHeight: 36, borderRadius: 10, alignItems: 'center', justifyContent: 'center', backgroundColor: 'rgba(255,255,255,0.08)' },
  presetOn: { backgroundColor: C.lime },
  presetText: { color: C.cream, fontSize: 12, fontFamily: 'Inter_700Bold' },
  presetTextOn: { color: C.limeInk },

  details: { flexDirection: 'row', alignItems: 'flex-start', gap: 12, minHeight: 100 },
  detailsIcon: { width: 40, height: 40, borderRadius: 20, alignItems: 'center', justifyContent: 'center', backgroundColor: 'rgba(198,240,62,0.14)' },
  detailsTitle: { color: C.cream, fontSize: 17, fontFamily: 'Inter_800ExtraBold' },
  detailsBody: { color: C.cream, fontSize: 14, fontFamily: 'Inter_600SemiBold', marginTop: 4 },
  detailsNote: { color: C.muted, fontSize: 13, fontFamily: 'Inter_500Medium', marginTop: 2, lineHeight: 18 },
});
