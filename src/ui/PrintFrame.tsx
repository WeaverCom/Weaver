import type { ReactNode } from "react";

/**
 * What gets printed, with the page margin inside it. Printing uses no page margin (that is where
 * browsers print the page title, address and date), so this table repeats an empty header and footer
 * row on every printed page to give each one its top and bottom margin. On screen it is a plain block
 * (see index.css).
 */
export function PrintFrame({ children, className }: { children: ReactNode; className?: string }) {
  return (
    <table className={["print-frame", className].filter(Boolean).join(" ")} role="presentation">
      <thead aria-hidden>
        <tr>
          <td>
            <div className="print-frame-spacer" />
          </td>
        </tr>
      </thead>
      <tbody>
        <tr>
          <td>{children}</td>
        </tr>
      </tbody>
      <tfoot aria-hidden>
        <tr>
          <td>
            <div className="print-frame-spacer" />
          </td>
        </tr>
      </tfoot>
    </table>
  );
}
