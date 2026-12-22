import { useEffect, useRef, useState } from "react";

import { api, demoRefusal, isDemoRefusal } from "../api.ts";
import { AlertIcon, CheckIcon, PencilIcon } from "../icons.tsx";
import { Breakable } from "../ui/breakable.tsx";

const maxName = 40;
const savedMs = 1600;

/**
 * Account name, plan, rename pencil and the identity line. The pencil turns the name into a field:
 * Enter saves, Escape cancels, leaving the field saves, and a blank name goes back to the default.
 */
export function AccountTitle(props: {
  readonly id: string;
  readonly headingId: string;
  /** What is shown now: the owner's name, else the default word. */
  readonly name: string;
  /** The owner-set name, null when none is set. */
  readonly custom: string | null;
  readonly plan: string | null;
  readonly identity: string | null;
  /** The name is a field now. The panel holds this, so a menu can start a rename too. */
  readonly editing: boolean;
  readonly onEditing: (editing: boolean) => void;
  readonly onRenamed: () => Promise<void>;
}) {
  const { id, name, custom, editing, onEditing, onRenamed } = props;
  // What the owner typed; null until the first change, while the field shows the current name.
  const [typed, setTyped] = useState<string | null>(null);
  const draft = typed ?? name;
  const [saved, setSaved] = useState(false);
  // Demo Mode refuses a rename; the title says so for a moment.
  const [refused, setRefused] = useState(false);
  const input = useRef<HTMLInputElement>(null);
  const finished = useRef(false);
  const live = useRef(true);
  const alive = (): boolean => live.current;
  useEffect(() => {
    live.current = true;
    return () => {
      live.current = false;
    };
  }, []);
  useEffect(() => {
    if (editing) {
      finished.current = false;
      input.current?.focus();
      input.current?.select();
    }
  }, [editing]);
  useEffect(() => {
    if (!saved && !refused) return;
    const timer = setTimeout(() => {
      setSaved(false);
      setRefused(false);
    }, savedMs);
    return () => clearTimeout(timer);
  }, [saved, refused]);

  const finish = async (save: boolean): Promise<void> => {
    if (finished.current) return;
    finished.current = true;
    onEditing(false);
    setTyped(null);
    if (!save) return;
    const next = draft.trim();
    if (next === (custom ?? "") || (custom === null && next === name)) return;
    try {
      await api.rename(id, next === "" ? null : next);
      await onRenamed();
      if (alive()) setSaved(true);
    } catch (cause) {
      // The name stays as it was; the next load shows the truth.
      if (alive() && isDemoRefusal(cause)) setRefused(true);
    }
  };

  return (
    <div className="titles">
      <h3 id={props.headingId}>
        {editing ? (
          <input
            ref={input}
            className="name-edit"
            aria-label="Account name"
            maxLength={maxName}
            value={draft}
            style={{ width: `${Math.max(6, draft.length + 2)}ch` }}
            onChange={(event) => setTyped(event.currentTarget.value)}
            onKeyDown={(event) => {
              if (event.key === "Enter") void finish(true);
              if (event.key === "Escape") void finish(false);
            }}
            onBlur={() => void finish(true)}
          />
        ) : (
          <span className="name">{name}</span>
        )}
        {props.plan === null ? null : (
          <span className="plan">
            <span className="sep" aria-hidden="true">
              ·
            </span>
            {props.plan}
          </span>
        )}
        {editing ? null : (
          <button
            className="rename"
            type="button"
            aria-label="Rename this account"
            onClick={() => onEditing(true)}
          >
            <PencilIcon />
          </button>
        )}
        {saved ? (
          <output className="saved">
            <CheckIcon /> Saved
          </output>
        ) : null}
        {refused ? (
          <output className="saved refused" title={demoRefusal}>
            <AlertIcon /> Demo Mode
          </output>
        ) : null}
      </h3>
      {props.identity === null ? null : (
        <div className="ident">
          <span className="who">
            <Breakable text={props.identity} />
          </span>
        </div>
      )}
    </div>
  );
}
