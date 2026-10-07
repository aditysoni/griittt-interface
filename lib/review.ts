import AsyncStorage from '@react-native-async-storage/async-storage';
import { requireOptionalNativeModule } from 'expo-modules-core';
import { track } from './analytics';

/**
 * Ask for a Play Store rating at a proud moment (a completed day, a level-up, a streak
 * badge) — never on day one, never twice in a quarter. Ratings decide store ranking,
 * and people rate kindly right after a win.
 *
 * Android shows Google's own in-app sheet, which may decide not to appear at all;
 * that's fine, it's still counted as asked.
 */

const KEY_FIRST_SEEN = 'grittt:firstSeenAt';
const KEY_LAST_ASKED = 'grittt:reviewAskedAt';
const KEY_WINS = 'grittt:reviewWins';
const DAY = 24 * 60 * 60 * 1000;

/** Not before this many days of use, and this many wins. */
const MIN_DAYS = 3;
const MIN_WINS = 3;
const COOLDOWN_DAYS = 90;

/** Record that the app has been seen; call once at startup. */
export async function markFirstSeen() {
  try {
    if (!(await AsyncStorage.getItem(KEY_FIRST_SEEN))) await AsyncStorage.setItem(KEY_FIRST_SEEN, String(Date.now()));
  } catch {}
}

export type Win = 'day_completed' | 'plan_level_up' | 'streak_badge' | 'checkpoint_done';

/** Count a win, and ask for a review if it's the right moment. */
export async function celebrateWin(win: Win) {
  try {
    const now = Date.now();
    const wins = Number(await AsyncStorage.getItem(KEY_WINS) || 0) + 1;
    await AsyncStorage.setItem(KEY_WINS, String(wins));
    const firstSeen = Number(await AsyncStorage.getItem(KEY_FIRST_SEEN) || now);
    const lastAsked = Number(await AsyncStorage.getItem(KEY_LAST_ASKED) || 0);
    if (now - firstSeen < MIN_DAYS * DAY || wins < MIN_WINS) return;
    if (lastAsked && now - lastAsked < COOLDOWN_DAYS * DAY) return;
    if (!requireOptionalNativeModule('ExpoStoreReview')) return; // older build
    const StoreReview = require('expo-store-review');
    if (!(await StoreReview.hasAction())) return;
    await AsyncStorage.setItem(KEY_LAST_ASKED, String(now));
    track('review_prompt_shown', { trigger: win });
    // A beat after the celebration, so it doesn't cover the moment itself.
    setTimeout(() => { StoreReview.requestReview().catch(() => {}); }, 1500);
  } catch {}
}
