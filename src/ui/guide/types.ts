/**
 * In-app guides: plain-language, step-by-step text written per language (not through t(), because a
 * guide is long prose that reads better written natively than assembled from keys).
 *
 * Inline text supports **bold** only. Blocks are rendered by guide/Blocks.tsx.
 */
export type ActionKey =
  /** The button that opens the folder picker. */
  | "choose-folder"
  /** Copy Weaver's database rules, with the rules shown underneath. */
  | "copy-rules"
  /** The box to paste Firebase's settings, and the Connect button. */
  | "paste-config"
  /** Save the campaign file to send to players. */
  | "share-file"
  /** The link and QR code that let players in. */
  | "invite"
  /** A button that opens the Firebase website in a new tab. */
  | "open-firebase";

export type Block =
  | { p: string }
  | { h: string }
  | { ol: string[] }
  | { ul: string[] }
  | { tip: string }
  | { warn: string }
  /** Something not everyone needs: only its title shows until it's opened. */
  | { fold: string; body: Block[] }
  | { table: { head: string[]; rows: string[][] } }
  | { action: ActionKey }
  /** Instructions that differ per cloud drive: shown as tabs. */
  | { services: { gdrive: string[]; dropbox: string[]; onedrive: string[] } };

export interface Step {
  title: string;
  body: Block[];
}

export interface GuideText {
  folder: Step[];
  firebase: Step[];
  /** Settings > Sync between devices: the person's own Firebase for their own devices. */
  personal: Step[];
  help: { id: string; title: string; body: Block[] }[];
}
