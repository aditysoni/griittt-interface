import { Platform, Share } from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { requireOptionalNativeModule } from 'expo-modules-core';
import { invites } from './api';
import { track } from './analytics';

/**
 * Challenge invites on the phone: sending one, and holding on to one that arrives
 * before the person can accept it (not signed up yet, or installed from the Play
 * Store through the link — the code then arrives via the install referrer).
 */

const PENDING = 'grittt:pendingInvite';
const REFERRER_CHECKED = 'grittt:installReferrerChecked';
const CODE = /^[A-HJ-NP-Z2-9]{6}$/;

/** Share the user's invite link for a challenge. Resolves true if the share sheet completed. */
export async function inviteFriend(token: string, challenge: { id: string; title: string; durationDays: number }) {
  const { url, code } = await invites.create(token, challenge.id);
  track('invite_created', { duration: challenge.durationDays });
  // Text with the link, not an image: WhatsApp/Telegram/Instagram turn the link into a
  // preview card with the poster (served by grittt.online), so it's image + link in one.
  const message = `Join my ${challenge.title} challenge on Grittt 💪 ${challenge.durationDays} days, together — we'll see each other's progress.\n${url}`;
  const r = await Share.share({ message, title: `Join my ${challenge.title} challenge` }).catch(() => null);
  const shared = r?.action === Share.sharedAction;
  if (shared) track('invite_shared', { code_len: code.length });
  return shared;
}

export async function setPendingInvite(code: string) {
  const c = code.toUpperCase();
  if (!CODE.test(c)) return;
  try { await AsyncStorage.setItem(PENDING, c); } catch {}
}

/** Takes the pending invite (and forgets it), or null. */
export async function takePendingInvite(): Promise<string | null> {
  try {
    const c = await AsyncStorage.getItem(PENDING);
    if (c) await AsyncStorage.removeItem(PENDING);
    return c && CODE.test(c) ? c : null;
  } catch {
    return null;
  }
}

/**
 * Once per install: if the app was installed from an invite link, the Play Store
 * passes "invite=CODE" as the install referrer. Store it as the pending invite.
 */
export async function checkInstallReferrer() {
  if (Platform.OS !== 'android') return;
  try {
    if (await AsyncStorage.getItem(REFERRER_CHECKED)) return;
    await AsyncStorage.setItem(REFERRER_CHECKED, '1');
    if (!requireOptionalNativeModule('ExpoApplication')) return; // older build
    const Application = require('expo-application');
    const referrer: string = await Application.getInstallReferrerAsync();
    const code = new URLSearchParams(referrer ?? '').get('invite');
    if (code) {
      await setPendingInvite(code);
      track('invite_install_attributed');
    }
  } catch {}
}
