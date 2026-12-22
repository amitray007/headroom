import type { ReactNode } from "react";

import "./tabs.css";

/** What a report tab shows: the report's name and time span, then its answer in two lines. */
export function TabFace(props: {
  readonly label: string;
  readonly span: string;
  readonly big: ReactNode;
  readonly cap: ReactNode;
}) {
  return (
    <>
      <span className="anl-tab-name">
        <span>{props.label}</span>
        <span className="anl-tab-span">{props.span}</span>
      </span>
      <span className="anl-tab-big">{props.big}</span>
      <span className="anl-tab-cap">{props.cap}</span>
    </>
  );
}
