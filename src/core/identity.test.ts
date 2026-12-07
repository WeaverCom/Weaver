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

  it("round-trips the code and rejects other text", async () => {
    const me = await newIdentity();
    expect(parseIdentityCode(identityCode(me))).toEqual(me);
    expect(parseIdentityCode("hello")).toBeUndefined();
  });
});
