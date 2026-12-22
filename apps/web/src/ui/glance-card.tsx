import { useId, type ReactNode } from "react";

import "./glance-card.css";

/** A small card: a header with a muted note or a pill, a body, and an optional footer. */
export function GlanceCard(props: {
  readonly title: string;
  readonly note: ReactNode;
  readonly footer?: ReactNode;
  /** Lay the footer out as a left part and a right-aligned figure (its children are two nodes). */
  readonly split?: boolean;
  readonly children: ReactNode;
}) {
  const headingId = useId();
  return (
    <section className="w-glance-card" aria-labelledby={headingId}>
      <div className="w-card">
        <header className="w-card-head">
          <h2 id={headingId}>{props.title}</h2>
          {typeof props.note === "string" ? (
            <span className="muted">{props.note}</span>
          ) : (
            props.note
          )}
        </header>
        <div className="w-card-body">{props.children}</div>
        {props.footer === undefined ? null : (
          <div className={props.split === true ? "w-card-foot w-split muted" : "w-card-foot muted"}>
            {props.footer}
          </div>
        )}
      </div>
    </section>
  );
}
