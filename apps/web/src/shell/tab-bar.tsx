import { useState, type ReactNode } from "react";

import { AccountsIcon, ChartIcon, TimelineIcon, WalletIcon } from "../icons.tsx";
import { href, type ViewId } from "../router.ts";
import { prefersReducedMotion } from "../ui/motion.ts";

/** The three ways to look at the accounts. A phone keeps them under one tab. */
export const accountViews: readonly ViewId[] = ["overview", "detailed", "compare"];

interface Tab {
  readonly title: string;
  readonly icon: ReactNode;
  readonly views: readonly ViewId[];
}

const tabs: readonly Tab[] = [
  { title: "Accounts", icon: <AccountsIcon />, views: accountViews },
  { title: "Timeline", icon: <TimelineIcon />, views: ["timeline"] },
  { title: "Wallet", icon: <WalletIcon />, views: ["wallet"] },
  { title: "Analytics", icon: <ChartIcon />, views: ["analytics"] },
];

export function tabTitle(view: ViewId): string {
  return tabs.find((tab) => tab.views.includes(view))?.title ?? "";
}

/**
 * The phone's main navigation, at the bottom where a thumb reaches it. Accounts reopens on the account view used
 * last, and pressing the tab that is already open scrolls its page back to the top.
 */
export function TabBar(props: { readonly view: ViewId }) {
  const [lastAccounts, setLastAccounts] = useState<ViewId>("overview");
  if (accountViews.includes(props.view) && lastAccounts !== props.view) setLastAccounts(props.view);
  return (
    <nav className="tab-bar" aria-label="View">
      {tabs.map((tab) => {
        const active = tab.views.includes(props.view);
        const target = tab.views === accountViews ? lastAccounts : tab.views[0];
        return target === undefined ? null : (
          <a
            key={tab.title}
            href={href({ page: target })}
            aria-current={active ? "page" : undefined}
            onClick={(event) => {
              if (!active) return;
              event.preventDefault();
              window.scrollTo({ top: 0, behavior: prefersReducedMotion() ? "auto" : "smooth" });
            }}
          >
            {tab.icon}
            {tab.title}
          </a>
        );
      })}
    </nav>
  );
}
