import { useEffect, useRef, useState } from "react";

import { api } from "../api.ts";
import { CloseIcon, DotsIcon, PauseIcon, PencilIcon, PlayIcon, RetryIcon } from "../icons.tsx";
import { useDevicePrefs } from "../lib/device-prefs.ts";
import { Button } from "../ui/button.tsx";
import { Dialog } from "../ui/dialog.tsx";
import { Menu, MenuItem } from "../ui/menu.tsx";
import { Spinner } from "../ui/spinner.tsx";

const failedMs = 1600;

/**
 * The account's actions on a phone: one button in the card's corner that opens them as a sheet. While one runs the
 * button is a spinner; a refusal or failure says so beside it. Disconnect asks in a sheet of its own.
 */
export function PhoneActions(props: {
  readonly id: string;
  readonly name: string;
  readonly paused: boolean;
  /** Disconnected, or before the first refresh, there is nothing to pause or refresh. */
  readonly running: boolean;
  /** The first refresh has not finished: only the name can change. */
  readonly waiting: boolean;
  readonly onRename: () => void;
  /** Reload the overview; resolves when the new list is in. */
  readonly onChanged: () => Promise<void>;
  readonly onDisconnected: () => void;
}) {
  const { id, name, paused, onChanged } = props;
  const { demo } = useDevicePrefs();
  const [state, setState] = useState<"idle" | "busy" | "failed">("idle");
  const [asking, setAsking] = useState(false);
  const live = useRef(true);
  useEffect(() => {
    live.current = true;
    return () => {
      live.current = false;
    };
  }, []);
  useEffect(() => {
    if (state !== "failed") return;
    const timer = setTimeout(() => setState("idle"), failedMs);
    return () => clearTimeout(timer);
  }, [state]);

  /** The overview reloads after a refresh even when it failed, so the card shows what happened. */
  const run = async (act: () => Promise<unknown>): Promise<boolean> => {
    setState("busy");
    let ok = true;
    try {
      await act();
    } catch {
      ok = false;
    }
    if (ok || !demo) await onChanged().catch(() => undefined);
    if (live.current) setState(ok ? "idle" : "failed");
    return ok;
  };
  const disconnect = async (): Promise<void> => {
    setState("busy");
    try {
      await api.disconnect(id);
    } catch {
      if (!live.current) return;
      setAsking(false);
      setState("failed");
      return;
    }
    setAsking(false);
    props.onDisconnected();
  };

  return (
    <>
      {state === "failed" ? (
        <output className="saved refused">{demo ? "Demo Mode" : "Failed"}</output>
      ) : (
        <output className="sr">{state === "busy" ? `Updating ${name}` : ""}</output>
      )}
      <Menu
        variant="row"
        label={`Actions for ${name}`}
        trigger={state === "busy" ? <Spinner /> : <DotsIcon />}
        triggerClassName="btn quiet sm kebab"
        busy={state === "busy"}
      >
        {props.running ? (
          <>
            <MenuItem icon={<RetryIcon />} onSelect={() => void run(() => api.refresh(id))}>
              Refresh
            </MenuItem>
            <MenuItem
              icon={paused ? <PlayIcon /> : <PauseIcon />}
              onSelect={() => void run(() => api.pause(id, !paused))}
            >
              {paused ? "Resume" : "Pause"}
            </MenuItem>
          </>
        ) : null}
        <MenuItem icon={<PencilIcon />} onSelect={props.onRename}>
          Rename
        </MenuItem>
        {props.waiting ? null : (
          <MenuItem danger icon={<CloseIcon />} onSelect={() => setAsking(true)}>
            Disconnect
          </MenuItem>
        )}
      </Menu>
      <Dialog open={asking} onClose={() => setAsking(false)} title={`Disconnect ${name}?`}>
        <section className="dsec">
          <p className="secondary" style={{ margin: 0 }}>
            Its saved sign-in is deleted and tracking stops.
          </p>
          <div className="row">
            <Button onClick={() => setAsking(false)}>Cancel</Button>
            <Button
              variant="danger"
              busy={state === "busy"}
              busyLabel="Disconnecting"
              onClick={() => void disconnect()}
            >
              Disconnect
            </Button>
          </div>
        </section>
      </Dialog>
    </>
  );
}
