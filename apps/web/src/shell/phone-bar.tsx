import type { ReactNode } from "react";

import { ChevronLeftIcon, PlusIcon } from "../icons.tsx";
import { href, views, type ViewId } from "../router.ts";
import { ViewSwitcher } from "../ui/view-switcher.tsx";
import { accountViews, tabTitle } from "./tab-bar.tsx";

/**
 * The phone's title bar, which stays at the top while the page scrolls under it: the name of the tab and the
 * actions, or on the connect pages a way back. The Accounts tab adds its three views beneath.
 */
export function PhoneBar(props: {
  /** The view being shown, or null on the connect pages. */
  readonly view: ViewId | null;
  /** The bell and the avatar. */
  readonly children: ReactNode;
}) {
  const { view } = props;
  return (
    <>
      <header className="phone-bar">
        {view === null ? (
          <a className="phone-back" href={href({ page: "overview" })} aria-label="Back to Accounts">
            <ChevronLeftIcon />
          </a>
        ) : null}
        <h1 className="phone-title">{view === null ? "Connect" : tabTitle(view)}</h1>
        <nav aria-label="Page">
          {view === null ? null : (
            <a className="bell" href={href({ page: "connect" })} aria-label="Connect an Account">
              <PlusIcon />
            </a>
          )}
          {props.children}
        </nav>
      </header>
      {view !== null && accountViews.includes(view) ? (
        <ViewSwitcher
          active={view}
          views={views.filter((entry) => accountViews.includes(entry.id))}
        />
      ) : null}
    </>
  );
}
