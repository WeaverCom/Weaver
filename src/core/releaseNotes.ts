/**
 * A release's notes as "What's new" shows them: plain text, without the "Download" section, which is of no use
 * to someone whose Weaver already found the update. The notes themselves are docs/releases/<version>.md.
 */
export const whatsNew = (notes: string): string =>
  notes
    .replace(/\r\n/g, "\n")
    .replace(/^## Download\n[\s\S]*?(?=^## |$(?![\s\S]))/m, "")
    .replace(/^(?:#+|>) /gm, "")
    .replace(/\[([^\]]+)\]\([^)]*\)/g, "$1")
    .replace(/\*\*|`/g, "")
    .trim();
