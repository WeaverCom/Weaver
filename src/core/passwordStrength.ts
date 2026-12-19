/**
 * How hard a password is to guess, estimated the way password crackers work (zxcvbn): common passwords,
 * names, words in English, Portuguese and Spanish, dates, repeats, sequences, keyboard patterns, l33t.
 * The dictionaries are big, so they load only when someone sets a password.
 *
 * Weaver asks for the top score, 4 (an estimated 10^10 guesses or more). With each guess costing an Argon2id
 * run (core/vault.ts), that's out of reach for someone who copies a vault and tries passwords on their own;
 * a 3 (under 10^10) could fall in days to a well-equipped attacker.
 */
import type { ZxcvbnFactory } from "@zxcvbn-ts/core";
import { MIN_PASSWORD } from "./vault";

export const STRONG_ENOUGH = 4;

export class WeakPassword extends Error {
  constructor() {
    super("Password too easy to guess");
  }
}

export interface Strength {
  /** 0 (guessed at once) to 4 (very hard to guess). */
  score: 0 | 1 | 2 | 3 | 4;
  ok: boolean;
  /** What's wrong, from the estimator, in the interface language when it has it. */
  warning?: string;
  suggestions: string[];
}

let loading: Promise<ZxcvbnFactory> | undefined;

/** The estimator, with feedback in `locale` ("en", "pt", "es"). Loaded once. */
function estimator(locale: string): Promise<ZxcvbnFactory> {
  loading ??= (async () => {
    const [core, common, en, pt, es] = await Promise.all([
      import("@zxcvbn-ts/core"),
      import("@zxcvbn-ts/language-common"),
      import("@zxcvbn-ts/language-en"),
      import("@zxcvbn-ts/language-pt-br"),
      import("@zxcvbn-ts/language-es-es"),
    ]);
    const translations = locale === "pt" ? pt.translations : locale === "es" ? es.translations : en.translations;
    return new core.ZxcvbnFactory({
      translations,
      graphs: common.adjacencyGraphs,
      dictionary: { ...common.dictionary, ...en.dictionary, ...pt.dictionary, ...es.dictionary },
      useLevenshteinDistance: true,
    });
  })();
  return loading;
}

/**
 * How strong `password` is. `related` are words an attacker would try first (the app's name, the person's
 * characters): passwords built on them count as weaker.
 */
export async function passwordStrength(password: string, related: string[] = [], locale = "en"): Promise<Strength> {
  if (!password) return { score: 0, ok: false, suggestions: [] };
  const z = await estimator(locale);
  const r = z.check(password.slice(0, 100), ["weaver", "dnd", "dungeons", "dragons", ...related]);
  const score = r.score as Strength["score"];
  return {
    score,
    ok: score >= STRONG_ENOUGH && password.length >= MIN_PASSWORD,
    ...(r.feedback.warning ? { warning: r.feedback.warning } : {}),
    suggestions: r.feedback.suggestions,
  };
}
