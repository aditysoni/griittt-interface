// "Profile picture" sheet: take or choose a photo, or pick an animated character.
// The choice is previewed big at the top and only saved on Save.

import React, { useEffect, useRef, useState } from 'react';
import { ActivityIndicator, Alert, Modal, Platform, Pressable, ScrollView, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Image } from 'expo-image';
import { Ionicons } from '@expo/vector-icons';
import * as ImagePicker from 'expo-image-picker';
import * as Haptics from 'expo-haptics';
import { useAuth } from '../../lib/auth';
import { users } from '../../lib/api';
import { track } from '../../lib/analytics';
import { useTheme } from '../ThemeContext';
import { Avatar } from './Avatar';
import { AnimatedAvatar } from './AnimatedAvatar';
import { AVATAR_PRESETS, presetById, type AvatarPreset } from './presets';
import { AvatarCelebration } from './AvatarCelebration';

type Choice =
  | { kind: 'preset'; id: string }
  | { kind: 'photo'; uri: string; base64: string }
  | { kind: 'none' };

/** Square-cropped photo → ~384 px JPEG, base64. Small enough to upload on mobile data. */
async function shrink(uri: string): Promise<string> {
  try {
    const M = require('expo-image-manipulator') as typeof import('expo-image-manipulator');
    const out = await M.manipulateAsync(uri, [{ resize: { width: 384 } }], { compress: 0.75, format: M.SaveFormat.JPEG, base64: true });
    if (out.base64) return out.base64;
  } catch {
    // An older dev build without the module: send the cropped photo as it is.
  }
  const { File } = require('expo-file-system') as typeof import('expo-file-system');
  return new File(uri).base64();
}

export function AvatarPicker({ visible, onClose }: { visible: boolean; onClose: () => void }) {
  const { theme } = useTheme();
  const { token, user, refreshUser } = useAuth();
  // A newly saved character takes a bow once the sheet has gone.
  const [celebrate, setCelebrate] = useState<AvatarPreset | null>(null);
  const pendingCelebrate = useRef<AvatarPreset | null>(null);
  const showCelebration = () => {
    if (pendingCelebrate.current) { setCelebrate(pendingCelebrate.current); pendingCelebrate.current = null; }
  };
  useEffect(() => {
    // iOS waits for the sheet's onDismiss; Android has none, so wait out the slide.
    if (!visible && pendingCelebrate.current && Platform.OS !== 'ios') {
      const t = setTimeout(showCelebration, 280);
      return () => clearTimeout(t);
    }
  }, [visible]);
  const [choice, setChoice] = useState<Choice | null>(null);
  const [busy, setBusy] = useState<'photo' | 'save' | null>(null);
  // Taps per character: each tap plays that character's next move.
  const [plays, setPlays] = useState<Record<string, number>>({});

  function selectPreset(id: string) {
    setChoice({ kind: 'preset', id });
    setPlays(prev => ({ ...prev, [id]: (prev[id] ?? 0) + 1 }));
    Haptics.selectionAsync().catch(() => {});
  }

  useEffect(() => { if (visible) { setChoice(null); setBusy(null); setPlays({}); } }, [visible]);

  async function pickPhoto(source: 'camera' | 'library') {
    const perm = source === 'camera'
      ? await ImagePicker.requestCameraPermissionsAsync()
      : await ImagePicker.requestMediaLibraryPermissionsAsync();
    if (!perm.granted) { Alert.alert('Permission needed', `Allow ${source === 'camera' ? 'camera' : 'photo'} access for Grittt in Settings.`); return; }
    const launch = source === 'camera' ? ImagePicker.launchCameraAsync : ImagePicker.launchImageLibraryAsync;
    const r = await launch({ mediaTypes: ['images'], allowsEditing: true, aspect: [1, 1], quality: 0.9 });
    if (r.canceled || !r.assets?.[0]) return;
    setBusy('photo');
    try {
      const base64 = await shrink(r.assets[0].uri);
      setChoice({ kind: 'photo', uri: `data:image/jpeg;base64,${base64}`, base64 });
    } catch {
      Alert.alert('Photo', "Couldn't use that photo. Try another one.");
    } finally { setBusy(null); }
  }

  async function save() {
    if (!token || !choice) { onClose(); return; }
    setBusy('save');
    try {
      await users.setAvatar(token,
        choice.kind === 'preset' ? { preset: choice.id }
          : choice.kind === 'photo' ? { photoBase64: choice.base64 }
            : { remove: true });
      track('avatar_changed', { kind: choice.kind, ...(choice.kind === 'preset' ? { preset: choice.id } : {}) });
      await refreshUser();
      if (choice.kind === 'preset') pendingCelebrate.current = presetById(choice.id);
      onClose();
    } catch (err: any) {
      Alert.alert('Profile picture', err?.message ?? 'Could not save. Try again.');
    } finally { setBusy(null); }
  }

  const current = user?.avatar_url ?? null;
  const selectedPreset = choice?.kind === 'preset' ? choice.id
    : !choice && current?.startsWith('preset:') ? current.slice(7) : null;
  const hasPicture = choice ? choice.kind !== 'none' : !!current;

  return (
    <>
    <Modal visible={visible} animationType="slide" presentationStyle={Platform.OS === 'ios' ? 'pageSheet' : undefined} onRequestClose={onClose}
      onDismiss={showCelebration}>
      <SafeAreaView style={[st.safe, { backgroundColor: theme.bg }]} edges={Platform.OS === 'ios' ? ['bottom'] : ['top', 'bottom']}>
        <View style={[st.header, { borderBottomColor: theme.border }]}>
          <TouchableOpacity onPress={onClose} hitSlop={10}><Text style={[st.headerBtn, { color: theme.textSecondary }]}>Cancel</Text></TouchableOpacity>
          <Text style={[st.title, { color: theme.text }]}>Profile picture</Text>
          <TouchableOpacity onPress={save} disabled={!choice || !!busy} hitSlop={10}>
            {busy === 'save' ? <ActivityIndicator color={theme.text} />
              : <Text style={[st.headerBtn, { color: choice ? theme.accent : theme.textTertiary, fontFamily: 'Inter_900Black' }]}>Save</Text>}
          </TouchableOpacity>
        </View>

        <ScrollView contentContainerStyle={st.body}>
          <View style={st.preview}>
            {busy === 'photo' ? (
              <View style={[st.previewBox, { backgroundColor: theme.surface }]}><ActivityIndicator color={theme.text} /></View>
            ) : choice?.kind === 'photo' ? (
              <Image source={{ uri: choice.uri }} style={st.previewBox} contentFit="cover" />
            ) : choice?.kind === 'preset' ? (
              <Avatar key={choice.id} url={`preset:${choice.id}`} size={120} play={plays[choice.id]} />
            ) : (
              <Avatar url={choice?.kind === 'none' ? null : current} name={user?.name} size={120} />
            )}
          </View>

          <View style={st.photoRow}>
            <TouchableOpacity style={[st.photoBtn, { borderColor: theme.border, backgroundColor: theme.card }]} onPress={() => pickPhoto('camera')} disabled={!!busy}>
              <Ionicons name="camera" size={18} color={theme.text} />
              <Text style={[st.photoText, { color: theme.text }]}>Take photo</Text>
            </TouchableOpacity>
            <TouchableOpacity style={[st.photoBtn, { borderColor: theme.border, backgroundColor: theme.card }]} onPress={() => pickPhoto('library')} disabled={!!busy}>
              <Ionicons name="images" size={18} color={theme.text} />
              <Text style={[st.photoText, { color: theme.text }]}>Choose photo</Text>
            </TouchableOpacity>
          </View>

          <Text style={[st.label, { color: theme.textSecondary }]}>OR PICK A CHARACTER</Text>
          <View style={st.grid}>
            {AVATAR_PRESETS.map(p => {
              const on = selectedPreset === p.id;
              return (
                <Pressable key={p.id} style={st.tile} onPress={() => selectPreset(p.id)}
                  accessibilityRole="button" accessibilityState={{ selected: on }} accessibilityLabel={`${p.label} avatar`}>
                  <View style={[st.ring, { borderColor: on ? theme.accent : 'transparent' }]}>
                    <AnimatedAvatar preset={p} size={62} play={plays[p.id]} />
                  </View>
                  <Text style={[st.tileLabel, { color: on ? theme.text : theme.textSecondary }]}>{p.label}</Text>
                </Pressable>
              );
            })}
          </View>

          {hasPicture && (
            <TouchableOpacity style={st.remove} onPress={() => setChoice({ kind: 'none' })} disabled={!!busy}>
              <Text style={[st.removeText, { color: theme.danger }]}>Remove picture</Text>
            </TouchableOpacity>
          )}
        </ScrollView>
      </SafeAreaView>
    </Modal>
    <AvatarCelebration preset={celebrate} onDone={() => setCelebrate(null)} />
    </>
  );
}

const st = StyleSheet.create({
  safe:       { flex: 1 },
  header:     { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: 18, paddingVertical: 14, borderBottomWidth: StyleSheet.hairlineWidth },
  headerBtn:  { fontFamily: 'Inter_700Bold', fontSize: 15, minWidth: 56 },
  title:      { fontFamily: 'Inter_900Black', fontSize: 16 },
  body:       { padding: 20, paddingBottom: 40 },
  preview:    { alignItems: 'center', marginTop: 6, marginBottom: 20 },
  previewBox: { width: 120, height: 120, borderRadius: 60, alignItems: 'center', justifyContent: 'center' },
  photoRow:   { flexDirection: 'row', gap: 10, marginBottom: 24 },
  photoBtn:   { flex: 1, flexDirection: 'row', gap: 8, alignItems: 'center', justifyContent: 'center', paddingVertical: 13, borderWidth: 1, borderRadius: 12 },
  photoText:  { fontFamily: 'Inter_700Bold', fontSize: 14 },
  label:      { fontFamily: 'Inter_700Bold', fontSize: 10, letterSpacing: 2, marginBottom: 12 },
  grid:       { flexDirection: 'row', flexWrap: 'wrap', marginHorizontal: -4 },
  tile:       { width: '25%', alignItems: 'center', paddingVertical: 8 },
  ring:       { padding: 3, borderRadius: 40, borderWidth: 2.5 },
  tileLabel:  { fontFamily: 'Inter_700Bold', fontSize: 11, marginTop: 5 },
  remove:     { alignSelf: 'center', marginTop: 22, padding: 8 },
  removeText: { fontFamily: 'Inter_700Bold', fontSize: 14 },
});
