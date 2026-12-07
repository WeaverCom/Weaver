import { describe, expect, it } from "vitest";
import { newIdentity } from "./identity";
import { newCampaignKey, seal, unseal } from "./seal";

describe("sealed records", () => {
  it("encrypts with the campaign key and reports a verified signer", async () => {
    const me = await newIdentity();
    const key = newCampaignKey();
    const text = await seal({ hello: "secret rules" }, { key, signer: me.signing });
    expect(text).not.toContain("secret rules");
    const opened = await unseal(text, { key });
    expect(opened?.value).toEqual({ hello: "secret rules" });
    expect(opened?.signer).toBe(me.signing.publicKey);
  });

  it("rejects a wrong key, a tampered payload and a forged signer", async () => {
    const me = await newIdentity();
    const other = await newIdentity();
    const key = newCampaignKey();
    const text = await seal({ a: 1 }, { key, signer: me.signing });
    expect(await unseal(text, { key: newCampaignKey() })).toBeUndefined();
    const env = JSON.parse(text);
    expect(await unseal(JSON.stringify({ ...env, pub: other.signing.publicKey }), { key })).toBeUndefined();
    const plain = JSON.parse(await seal({ a: 1 }, { signer: me.signing }));
    expect(await unseal(JSON.stringify({ ...plain, payload: '{"a":2}' }), {})).toBeUndefined();
  });

  it("accepts plain JSON only on channels without a key", async () => {
    expect((await unseal('{"a":1}', {}))?.value).toEqual({ a: 1 });
    expect(await unseal('{"a":1}', { key: newCampaignKey() })).toBeUndefined();
  });

  it("handles large records", async () => {
    const key = newCampaignKey();
    const big = { notes: "x".repeat(300_000) };
    expect((await unseal(await seal(big, { key }), { key }))?.value).toEqual(big);
  });
});
