import React, { useEffect, useRef, useState } from 'react';
import {
  Alert,
  Animated,
  Easing,
  Image,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  useWindowDimensions,
  TextInput,
  View,
} from 'react-native';
import { Link } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useAuth } from '../../lib/auth';
import { useTheme, AppTheme } from '../../components/ThemeContext';
import { PasswordInput } from '../../components/PasswordInput';
import { DarkBackground } from '../../components/DarkBackground';
import { GoogleSignInButton } from '../../components/GoogleSignInButton';
import { AppleSignInButton } from '../../components/AppleSignInButton';
import { KeyboardAvoider } from '../../components/KeyboardAvoider';

/** The real brand mark, from the landing-page lockup. The tile keeps the logo's
 *  own cream in both themes — green-on-cream is the mark, and it's what the app
 *  icon and the landing page show. */
const LOGO_CREAM = '#F6EFE4';

function Logomark() {
  return (
    <View style={logoStyles.tile}>
      <Image
        source={require('../../assets/logo-g.png')}
        resizeMode="contain"
        style={logoStyles.glyph}
      />
    </View>
  );
}

const logoStyles = StyleSheet.create({
  tile: {
    width: 64, height: 64, borderRadius: 18,
    backgroundColor: LOGO_CREAM,
    alignItems: 'center', justifyContent: 'center',
    overflow: 'hidden',
  },
  glyph: { width: 40, height: 40 },
});

export default function LoginScreen() {
  const { theme } = useTheme();
  const s = React.useMemo(() => makeStyles(theme), [theme]);
  const insets = useSafeAreaInsets();
  // Small phones (SE, mini): a tighter brand block so the whole screen still fits.
  const compact = useWindowDimensions().height < 760;

  const { login, loginWithGoogle, loginWithApple } = useAuth();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [loading, setLoading] = useState(false);
  const [googleLoading, setGoogleLoading] = useState(false);
  const [appleLoading, setAppleLoading] = useState(false);
  const [focused, setFocused] = useState<'email' | 'password' | null>(null);

  // ── Animations (built-in Animated — native-driven, no extra native deps) ──
  const steps = useRef([0, 1, 2, 3].map(() => new Animated.Value(0))).current;
  const glow = useRef(new Animated.Value(0)).current;
  const btnScale = useRef(new Animated.Value(1)).current;

  useEffect(() => {
    // Staggered fade + rise for each section.
    Animated.stagger(
      110,
      steps.map((v) =>
        Animated.timing(v, {
          toValue: 1,
          duration: 620,
          easing: Easing.out(Easing.cubic),
          useNativeDriver: true,
        })
      )
    ).start();

    // Slow "breathing" lime glow behind the wordmark.
    Animated.loop(
      Animated.sequence([
        Animated.timing(glow, {
          toValue: 1,
          duration: 2400,
          easing: Easing.inOut(Easing.quad),
          useNativeDriver: true,
        }),
        Animated.timing(glow, {
          toValue: 0,
          duration: 2400,
          easing: Easing.inOut(Easing.quad),
          useNativeDriver: true,
        }),
      ])
    ).start();
  }, []);

  const enter = (i: number) => ({
    opacity: steps[i],
    transform: [
      { translateY: steps[i].interpolate({ inputRange: [0, 1], outputRange: [26, 0] }) },
    ],
  });

  function pressIn() {
    Animated.spring(btnScale, { toValue: 0.96, useNativeDriver: true, speed: 40, bounciness: 0 }).start();
  }
  function pressOut() {
    Animated.spring(btnScale, { toValue: 1, useNativeDriver: true, speed: 20, bounciness: 8 }).start();
  }

  async function handleApple() {
    setAppleLoading(true);
    try {
      await loginWithApple();
    } catch (err: any) {
      // Closing Apple's sheet throws ERR_REQUEST_CANCELED: not an error.
      if (err?.code === 'ERR_REQUEST_CANCELED') return;
      // eslint-disable-next-line no-console
      console.error('Apple sign-in error', err);
      Alert.alert('Apple Sign-In', err?.message || 'Could not sign in with Apple.');
    } finally {
      setAppleLoading(false);
    }
  }

  async function handleGoogle() {
    setGoogleLoading(true);
    try {
      await loginWithGoogle();
    } catch (err: any) {
      // eslint-disable-next-line no-console
      console.error('Google sign-in error', err);
      Alert.alert('Google Sign-In', err?.message || 'Could not sign in with Google.');
    } finally {
      setGoogleLoading(false);
    }
  }

  async function handleLogin() {
    if (!email.trim() || !password) {
      Alert.alert('Error', 'Please enter email and password');
      return;
    }
    setLoading(true);
    try {
      await login(email.trim().toLowerCase(), password);
    } catch (err: any) {
      // eslint-disable-next-line no-console
      console.error('Login error', err);
      Alert.alert('Login Failed', err.message || 'Invalid credentials');
    } finally {
      setLoading(false);
    }
  }

  // Fits one screen. It only scrolls when it can't fit: keyboard open, or a small phone.
  const [boxH, setBoxH] = useState(0);
  const [contentH, setContentH] = useState(0);
  const canScroll = boxH > 0 && contentH > boxH + 1;

  return (
    <DarkBackground>
      <KeyboardAvoider style={s.flex}>
        <ScrollView
          style={s.flex}
          contentContainerStyle={[s.container, { paddingTop: insets.top + 20, paddingBottom: insets.bottom + 16 }]}
          keyboardShouldPersistTaps="handled"
          scrollEnabled={canScroll}
          bounces={canScroll}
          showsVerticalScrollIndicator={false}
          onLayout={e => setBoxH(e.nativeEvent.layout.height)}
          onContentSizeChange={(_, h) => setContentH(h)}
        >
          {/* ── Brand ── */}
          <Animated.View style={[s.hero, enter(0)]}>
            <View style={[s.markWrap, compact && { height: 64, marginBottom: 6 }]}>
              <Animated.View
                pointerEvents="none"
                style={[
                  s.glow,
                  {
                    opacity: glow.interpolate({ inputRange: [0, 1], outputRange: [0.14, 0.3] }),
                    transform: [{ scale: glow.interpolate({ inputRange: [0, 1], outputRange: [0.85, 1.15] }) }],
                  },
                ]}
              />
              <Animated.View style={{ transform: [{ translateY: glow.interpolate({ inputRange: [0, 1], outputRange: [0, -3] }) }] }}>
                <Logomark />
              </Animated.View>
            </View>
            <Text style={[s.logo, compact && { fontSize: 34, lineHeight: 40 }]}>
              GRITT<Text style={s.logoAccent}>T</Text>
            </Text>
            {!compact && <Text style={s.kicker}>DISCIPLINE · IDENTITY · MOMENTUM</Text>}
          </Animated.View>

          {/* ── Sign in ── */}
          <View style={s.main}>
            <Animated.View style={enter(1)}>
              <Text style={s.title}>Welcome back</Text>
              <Text style={s.subtitle}>Pick up where your streak left off.</Text>
            </Animated.View>

            <Animated.View style={[s.form, enter(2)]}>
              <TextInput
                style={[s.input, focused === 'email' && s.inputFocused]}
                value={email}
                onChangeText={setEmail}
                onFocus={() => setFocused('email')}
                onBlur={() => setFocused(null)}
                placeholder="Email"
                placeholderTextColor={theme.textTertiary}
                autoCapitalize="none"
                keyboardType="email-address"
                autoComplete="email"
                textContentType="emailAddress"
                returnKeyType="next"
                accessibilityLabel="Email"
              />
              <PasswordInput
                style={[s.input, focused === 'password' && s.inputFocused]}
                value={password}
                onChangeText={setPassword}
                onFocus={() => setFocused('password')}
                onBlur={() => setFocused(null)}
                placeholder="Password"
                placeholderTextColor={theme.textTertiary}
                iconColor={theme.textTertiary}
                returnKeyType="done"
                onSubmitEditing={handleLogin}
                accessibilityLabel="Password"
              />
              <Animated.View style={{ transform: [{ scale: btnScale }], marginTop: 2 }}>
                <Pressable
                  onPress={handleLogin}
                  onPressIn={pressIn}
                  onPressOut={pressOut}
                  disabled={loading}
                  style={[s.btn, loading && s.btnDisabled]}
                >
                  <Text style={s.btnText}>{loading ? 'Signing in…' : 'Sign In'}</Text>
                </Pressable>
              </Animated.View>
            </Animated.View>

            <Animated.View style={[s.altGroup, enter(3)]}>
              <View style={s.divider}>
                <View style={s.dividerLine} />
                <Text style={s.dividerText}>OR</Text>
                <View style={s.dividerLine} />
              </View>
              {/* Renders only on iOS (App Store rule 4.8); nothing on Android. */}
              <AppleSignInButton onPress={handleApple} loading={appleLoading} type="SIGN_IN" isDark={theme.isDark} />
              <GoogleSignInButton onPress={handleGoogle} loading={googleLoading} label="Sign in with Google" />
            </Animated.View>
          </View>

          {/* ── New here ── one way in: onboarding creates the account at the end. */}
          <Animated.View style={enter(3)}>
            <Link href={'/(auth)/onboarding' as any} asChild>
              <Pressable style={({ pressed }) => [s.getStartedBtn, pressed && { opacity: 0.7 }]} hitSlop={6}>
                <Text style={s.getStartedText}>
                  New to Grittt? <Text style={s.getStartedStrong}>Create an account →</Text>
                </Text>
              </Pressable>
            </Link>
          </Animated.View>
        </ScrollView>
      </KeyboardAvoider>
    </DarkBackground>
  );
}

function makeStyles(t: AppTheme) {
  return StyleSheet.create({
    flex: { flex: 1 },
    container: {
      flexGrow: 1,
      paddingHorizontal: 24,
      gap: 20,
    },

    // Brand
    // Takes the free space above the form and centres the brand in it.
    hero: { flexGrow: 1, alignItems: 'center', justifyContent: 'center', minHeight: 120 },
    markWrap: { alignItems: 'center', justifyContent: 'center', height: 76, width: 160, marginBottom: 10 },
    glow: {
      position: 'absolute',
      width: 116,
      height: 116,
      borderRadius: 58,
      backgroundColor: t.accent,
    },
    logo: {
      fontFamily: 'BricolageGrotesque_800ExtraBold',
      fontSize: 40,
      lineHeight: 46,
      color: t.text,
      letterSpacing: 1,
    },
    logoAccent: { color: t.accent },
    kicker: {
      fontFamily: 'SpaceGrotesk_600SemiBold',
      color: t.textTertiary,
      fontSize: 10,
      letterSpacing: 2.4,
      marginTop: 6,
    },
    main: { gap: 18 },

    // Title
    title: {
      fontFamily: 'BricolageGrotesque_700Bold',
      fontSize: 28,
      color: t.text,
      letterSpacing: -0.4,
    },
    subtitle: {
      fontFamily: 'Inter_400Regular',
      fontSize: 14,
      color: t.textSecondary,
      marginTop: 4,
    },

    // Form
    form: { gap: 12 },
    label: {
      fontFamily: 'Inter_700Bold',
      color: t.textTertiary,
      fontSize: 11,
      letterSpacing: 1.4,
    },
    input: {
      backgroundColor: t.surface,
      borderWidth: 1.5,
      borderColor: t.border,
      borderRadius: 14,
      paddingHorizontal: 16,
      paddingVertical: 14,
      color: t.text,
      fontSize: 16,
      fontFamily: 'Inter_500Medium',
    },
    inputFocused: {
      borderColor: t.accent,
      backgroundColor: t.surfaceStrong,
    },
    btn: {
      backgroundColor: t.accent,
      borderRadius: 14,
      paddingVertical: 16,
      alignItems: 'center',
      justifyContent: 'center',
      shadowColor: t.accent,
      shadowOpacity: t.isDark ? 0.45 : 0.35,
      shadowRadius: 18,
      shadowOffset: { width: 0, height: 6 },
      elevation: 6,
    },
    btnDisabled: { opacity: 0.55 },
    btnText: {
      fontFamily: 'Inter_800ExtraBold',
      color: t.accentText,
      fontSize: 16,
      letterSpacing: 0.3,
    },

    // Alternatives
    altGroup: { gap: 12 },
    divider: { flexDirection: 'row', alignItems: 'center', gap: 12 },
    dividerLine: { flex: 1, height: 1, backgroundColor: t.border },
    dividerText: {
      fontFamily: 'Inter_700Bold',
      color: t.textTertiary,
      fontSize: 11,
      letterSpacing: 1.5,
    },
    getStartedBtn: { alignItems: 'center', paddingVertical: 10 },
    getStartedText: { fontFamily: 'Inter_500Medium', color: t.textSecondary, fontSize: 14.5 },
    getStartedStrong: { fontFamily: 'Inter_800ExtraBold', color: t.text },
  });
}
