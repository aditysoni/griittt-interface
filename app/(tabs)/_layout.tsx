import { useEffect } from 'react';
import { Tabs, router, type Href } from 'expo-router';
import { StyleSheet, TouchableOpacity, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useTheme } from '../../components/ThemeContext';

const TABS = [
  { name: 'index',      label: 'INDEX',    icon: 'grid-outline'      as const },
  { name: 'fuel',       label: 'FUEL',     icon: 'nutrition-outline' as const },
  { name: 'strength',   label: 'STRENGTH', icon: 'barbell-outline'   as const },
  { name: 'challenges', label: 'GRIND',    icon: 'flag-outline'      as const },
  { name: 'profile',    label: 'YOU',      icon: 'person-outline'    as const },
];

/** Long enough for the home tab's own requests to go first. */
const PRELOAD_DELAY_MS = 1500;

/** Route of each tab for prefetching; the (tabs) group isn't part of the URL. */
const hrefOf = (name: string) => (name === 'index' ? '/' : `/${name}`) as Href;

// Expo Router 58's tab bar gets `navigateToTab(routeKey)` and `insets` instead of
// a React Navigation `navigation` object (which is now undefined here).
function TabBar({ state, navigateToTab, insets }: any) {
  const { theme } = useTheme();

  // Tabs mount on first visit, so each one used to start its requests only when
  // tapped — a full spinner for one network round trip (~0.3-1s on a phone). Mount
  // them in the background instead, so the data is already there on first tap.
  useEffect(() => {
    const t = setTimeout(() => {
      for (const tab of TABS) {
        if (tab.name === state.routes[state.index]?.name) continue;
        try { router.prefetch(hrefOf(tab.name)); } catch { /* tab loads on tap as before */ }
      }
    }, PRELOAD_DELAY_MS);
    return () => clearTimeout(t);
    // Once per mount of the tab bar — not on every tab change.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  return (
    // Bottom padding follows the real safe area: the iPhone home bar, and the
    // Android gesture bar now that edge-to-edge is mandatory. 14 is the floor.
    <View style={[tb.root, { backgroundColor: theme.bg, borderTopColor: theme.border, paddingBottom: Math.max(insets?.bottom ?? 0, 14) }]}>
      {TABS.map((tab) => {
        const route = state.routes.find((r: any) => r.name === tab.name);
        if (!route) return null;
        const idx     = state.routes.indexOf(route);
        const focused = state.index === idx;

        return (
          <TouchableOpacity
            key={tab.name}
            style={tb.btn}
            onPress={() => { if (!focused) navigateToTab(route.key); }}
            activeOpacity={0.7}
          >
            {focused ? (
              <View style={[tb.pill, { backgroundColor: theme.text }]}>
                <Ionicons name={tab.icon} size={22} color={theme.bg} />
              </View>
            ) : (
              <Ionicons name={tab.icon} size={22} color={theme.textSecondary} style={{ opacity: 0.4 }} />
            )}
          </TouchableOpacity>
        );
      })}
    </View>
  );
}

const tb = StyleSheet.create({
  root: {
    flexDirection: 'row',
    borderTopWidth: 1,
    paddingTop: 12,
    paddingHorizontal: 8,
    alignItems: 'center',
  },
  btn: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  pill: {
    alignItems: 'center',
    justifyContent: 'center',
    padding: 10,
    borderRadius: 16,
  },
});

export default function TabsLayout() {
  return (
    <Tabs
      tabBar={(props) => <TabBar {...props} />}
      screenOptions={{ headerShown: false, animation: 'shift' }}
    >
      {TABS.map(t => <Tabs.Screen key={t.name} name={t.name} />)}
      <Tabs.Screen name="ai" options={{ href: null }} />
      <Tabs.Screen name="mirror" options={{ href: null }} />
    </Tabs>
  );
}
