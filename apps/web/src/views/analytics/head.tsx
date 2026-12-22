import type { ReactNode } from "react";

import { SectionArt } from "./section-art.tsx";
import type { sections } from "./sections.ts";

/**
 * The page header and the face of a section card, shared by the page and its skeleton so the two cannot drift. This
 * file has no chart code, so the skeleton can draw both before the charts load.
 */

/** The page header: the title and status line, then the account filter. */
export function Head(props: { readonly status: ReactNode; readonly children?: ReactNode }) {
  return (
    <div className="an-head">
      <div className="an-titles">
        <h1 className="an-title">Analytics</h1>
        <p className="an-status">{props.status}</p>
      </div>
      {props.children}
    </div>
  );
}

/** What a section card shows: the section's name and time span, its answer in one line, and its drawing. */
export function SectionFace(props: {
  readonly section: (typeof sections)[number];
  readonly answer: ReactNode;
}) {
  const { value, label, span } = props.section;
  return (
    <>
      <span className="an-tab-text">
        <span className="an-tab-name">
          <span>{label}</span>
          <span className="an-tab-span">{span}</span>
        </span>
        <span className="an-tab-big">{props.answer}</span>
      </span>
      <SectionArt section={value} />
    </>
  );
}
