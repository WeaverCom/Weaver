/**
 * A person's Weaver identity, the same on all their devices: the key that signs what they write to
 * campaign channels, and their sign-ins to each GM's Firebase project. It travels through the person's
 * own sync folder, or by copying a code to another device. It never goes into character or campaign
 * files, which get sent to other people.
 */
import { keygenAsync, etc } from "@noble/ed25519";
import { z } from "zod";

export const FirebaseSignIn = z.object({
  uid: z.string(),
  refreshToken: z.string(),
  createdAt: z.string(),
  /**
   * The key of this sign-in's own synced space (people/{uid}), kept when the person stops syncing so that
   * connecting the same project again can still read what's there.
   */
  syncKey: z.string().optional(),
});

/**
 * The person's own Firebase project for syncing their devices, and the key their records are encrypted
 * with there. Part of the identity so a transfer code connects another device in one step.
 */
export const PersonalSync = z.object({ apiKey: z.string(), projectId: z.string(), key: z.string(), createdAt: z.string() });
export type PersonalSync = z.infer<typeof PersonalSync>;

export const Identity = z.object({
  createdAt: z.string(),
  signing: z.object({ publicKey: z.string().regex(/^[0-9a-f]{64}$/), secretKey: z.string().regex(/^[0-9a-f]{64}$/) }),
  /** By Firebase project id. */
  firebase: z.record(z.string(), FirebaseSignIn).default({}),
  personalSync: PersonalSync.optional(),
});
export type Identity = z.infer<typeof Identity>;

export async function newIdentity(): Promise<Identity> {
  const { secretKey, publicKey } = await keygenAsync();
  return { createdAt: new Date().toISOString(), signing: { publicKey: etc.bytesToHex(publicKey), secretKey: etc.bytesToHex(secretKey) }, firebase: {} };
}

/**
 * Combines two copies of one person's identity (this device and the sync folder). For each part, the
 * older one wins, so every device settles on the same keys whichever syncs first.
 */
export function mergeIdentity(a: Identity, b: Identity): Identity {
  const older = a.createdAt <= b.createdAt ? a : b;
  const firebase = { ...b.firebase, ...a.firebase };
  for (const id of Object.keys(firebase)) {
    const x = a.firebase[id];
    const y = b.firebase[id];
    if (x && y) {
      const [keep, other] = x.createdAt <= y.createdAt ? [x, y] : [y, x];
      // A kept sync key survives whichever copy wins, when both are the same sign-in (it opens that space only).
      const syncKey = keep.syncKey ?? (other.uid === keep.uid ? other.syncKey : undefined);
      firebase[id] = syncKey ? { ...keep, syncKey } : keep;
    }
  }
  // The newest link wins, so moving to another project reaches every device.
  const ps = [a.personalSync, b.personalSync].filter((x) => !!x).sort((x, y) => (x.createdAt < y.createdAt ? 1 : -1))[0];
  return { createdAt: older.createdAt, signing: older.signing, firebase, ...(ps && { personalSync: ps }) };
}

const CODE_PREFIX = "weaver-id1:";

/** A code to paste on another of your own devices. Anyone who has it can act as you in your campaigns. */
export function identityCode(i: Identity): string {
  return CODE_PREFIX + btoa(JSON.stringify(i));
}

export function parseIdentityCode(code: string): Identity | undefined {
  const s = code.trim();
  if (!s.startsWith(CODE_PREFIX)) return undefined;
  try {
    const r = Identity.safeParse(JSON.parse(atob(s.slice(CODE_PREFIX.length))));
    return r.success ? r.data : undefined;
  } catch {
    return undefined;
  }
}
