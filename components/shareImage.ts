import type { RefObject } from 'react';
import { NativeModules, Share, TurboModuleRegistry, View } from 'react-native';
import type { ViewInstance } from 'react-native';
import { requireOptionalNativeModule } from 'expo-modules-core';

export type ShareFallback = { message: string; title?: string };

/** Whether this build has the native side of both packages. */
function hasImageShare(): boolean {
  try {
    const viewShot = TurboModuleRegistry.get('RNViewShot') ?? NativeModules.RNViewShot;
    return !!viewShot && !!requireOptionalNativeModule('ExpoSharing');
  } catch {
    return false;
  }
}

/**
 * Capture `ref` as a PNG and open the system share sheet with it; on any
 * failure, share `fallback` as text instead. Resolves true if the image went out.
 *
 * The native modules are required lazily on purpose: dev builds made before
 * react-native-view-shot / expo-sharing were added don't contain them, and both
 * throw at import when their native side is missing. Even a caught import error
 * shows as a red error screen in development, so we check the native side is
 * there first and only then require the JS — on old builds it degrades quietly
 * to the old text share.
 */
export async function shareView(
  ref: RefObject<ViewInstance | null>,
  fallback: ShareFallback,
  opts: { pixelRatio?: number } = {},
): Promise<boolean> {
  try {
    if (!ref.current) throw new Error('share card not mounted');
    if (!hasImageShare()) throw new Error('image sharing not in this build');
    const { captureRef } = require('react-native-view-shot');
    const Sharing = require('expo-sharing');
    if (!(await Sharing.isAvailableAsync())) throw new Error('sharing unavailable');

    const { width, height } = await measure(ref.current);
    const pr = opts.pixelRatio ?? 3;
    // Explicit output size so the file is the same 1080×1350 on every phone,
    // whatever the device's own pixel density.
    const uri: string = await captureRef(ref, {
      format: 'png',
      result: 'tmpfile',
      ...(width > 0 && height > 0 ? { width: Math.round(width * pr), height: Math.round(height * pr) } : {}),
    });
    await Sharing.shareAsync(uri, {
      mimeType: 'image/png',
      UTI: 'public.png',
      dialogTitle: fallback.title ?? 'Share',
    });
    return true;
  } catch {
    await Share.share({ message: fallback.message, title: fallback.title }).catch(() => {});
    return false;
  }
}

function measure(v: ViewInstance): Promise<{ width: number; height: number }> {
  return new Promise(resolve => {
    try { v.measure((_x, _y, width, height) => resolve({ width: width || 0, height: height || 0 })); }
    catch { resolve({ width: 0, height: 0 }); }
  });
}
