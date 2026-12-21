import { describe, expect, it } from "vitest";
import { identityCode, mergeIdentity, newIdentity, parseIdentityCode } from "./identity";

describe("identity", () => {
  it("merges two devices onto the older keys and keeps every Firebase sign-in", async () => {
    const a = { ...(await newIdentity()), createdAt: "2026-01-01T00:00:00.000Z" };
    const b = { ...(await newIdentity()), createdAt: "2026-02-01T00:00:00.000Z" };
    a.firebase = { p1: { uid: "ua", refreshToken: "ra", createdAt: "2026-03-01T00:00:00.000Z" } };
    b.firebase = { p1: { uid: "ub", refreshToken: "rb", createdAt: "2026-02-15T00:00:00.000Z" }, p2: { uid: "u2", refreshToken: "r2", createdAt: "2026-02-15T00:00:00.000Z" } };
    const m1 = mergeIdentity(a, b);
    const m2 = mergeIdentity(b, a);
    expect(m1).toEqual(m2);
    expect(m1.signing).toEqual(a.signing);
    expect(m1.firebase.p1.uid).toBe("ub");
    expect(m1.firebase.p2.uid).toBe("u2");
  });

  it("takes the newest Firebase link for syncing your devices", async () => {
    const a = await newIdentity();
    const b = await newIdentity();
    const old = { apiKey: "k", projectId: "old", key: "x", createdAt: "2026-01-01T00:00:00.000Z" };
    const neu = { ...old, projectId: "new", createdAt: "2026-02-01T00:00:00.000Z" };
    expect(mergeIdentity({ ...a, personalSync: old }, { ...b, personalSync: neu }).personalSync?.projectId).toBe("new");
    expect(mergeIdentity({ ...a, personalSync: neu }, { ...b, personalSync: old }).personalSync?.projectId).toBe("new");
    expect(mergeIdentity(a, { ...b, personalSync: old }).personalSync?.projectId).toBe("old");
    expect(mergeIdentity(a, b).personalSync).toBeUndefined();
  });

  it("keeps the key of a stopped sync for the same sign-in only", async () => {
    const a = { ...(await newIdentity()), createdAt: "2026-01-01T00:00:00.000Z" };
    const b = { ...(await newIdentity()), createdAt: "2026-02-01T00:00:00.000Z" };
    a.firebase = { p1: { uid: "u", refreshToken: "ra", createdAt: "2026-01-01T00:00:00.000Z" } };
    b.firebase = { p1: { uid: "u", refreshToken: "rb", createdAt: "2026-03-01T00:00:00.000Z", syncKey: "k" } };
    expect(mergeIdentity(a, b).firebase.p1).toMatchObject({ refreshToken: "ra", syncKey: "k" });
    b.firebase.p1.uid = "other";
    expect(mergeIdentity(a, b).firebase.p1.syncKey).toBeUndefined();
  });

  it("round-trips the code and rejects other text", async () => {
    const me = await newIdentity();
    expect(parseIdentityCode(identityCode(me))).toEqual(me);
    expect(parseIdentityCode("hello")).toBeUndefined();
  });
});
