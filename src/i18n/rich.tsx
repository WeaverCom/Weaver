import { Fragment, type ReactNode } from "react";
import { t } from "./index";

/**
 * Translated text with elements inside: tr("Read the rules: {short}.", { short: <Term>short rest</Term> }).
 * Each {name} is replaced by the matching element, so translators can move them around.
 */
export function tr(key: string, parts: Record<string, ReactNode>): ReactNode {
  const text = t(key);
  return text.split(/(\{\w+\})/g).map((piece, i) => {
    const m = /^\{(\w+)\}$/.exec(piece);
    return <Fragment key={i}>{m && m[1] in parts ? parts[m[1]] : piece}</Fragment>;
  });
}
