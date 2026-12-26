import { Asset } from 'expo-asset';

/**
 * Pictures shown on reminders: the user's own character on daily nudges and a
 * flame on streak alerts. The characters are drawn in code in the app, so
 * these are the same drawings rendered once to files (assets/notif/), because
 * a notification can only show an image file.
 *
 * iOS shows it as a thumbnail and full size when the reminder is expanded;
 * Android as the round picture on the right.
 */
const FILES: Record<string, number> = {
  streak: require('../assets/notif/streak.jpg'),
  arjun: require('../assets/notif/arjun.jpg'),
  priya: require('../assets/notif/priya.jpg'),
  kai: require('../assets/notif/kai.jpg'),
  zara: require('../assets/notif/zara.jpg'),
  ravi: require('../assets/notif/ravi.jpg'),
  mei: require('../assets/notif/mei.jpg'),
  noor: require('../assets/notif/noor.jpg'),
  leo: require('../assets/notif/leo.jpg'),
  ananya: require('../assets/notif/ananya.jpg'),
  sam: require('../assets/notif/sam.jpg'),
  isha: require('../assets/notif/isha.jpg'),
  dev: require('../assets/notif/dev.jpg'),
};

const uris = new Map<string, string | null>();

async function fileFor(key: string): Promise<string | undefined> {
  if (uris.has(key)) return uris.get(key) ?? undefined;
  let uri: string | null = null;
  try {
    const asset = Asset.fromModule(FILES[key]);
    await asset.downloadAsync();
    uri = asset.localUri?.startsWith('file://') ? asset.localUri : null;
  } catch {
    uri = null;
  }
  uris.set(key, uri);
  return uri ?? undefined;
}

/** The user's character for a daily nudge; none for a photo or no avatar. */
export function avatarImage(avatarUrl: string | null | undefined): Promise<string | undefined> {
  const id = avatarUrl?.startsWith('preset:') ? avatarUrl.slice('preset:'.length) : null;
  return id && FILES[id] ? fileFor(id) : Promise.resolve(undefined);
}

/** The flame shown on a streak alert. */
export function streakImage(): Promise<string | undefined> {
  return fileFor('streak');
}
