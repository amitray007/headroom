import { useState } from "react";

import { LoadFailed, NoAccounts } from "../../dashboard/states.tsx";
import { PlusIcon } from "../../icons.tsx";
import { useDevicePrefs } from "../../lib/device-prefs.ts";
import { useExchangeRates } from "../../lib/exchange-rates.ts";
import { useNow } from "../../lib/now.ts";
import { useWallet } from "../../lib/wallet-store.ts";
import { localDay } from "@headroom/view-model/wallet-dates";
import {
  currencies,
  currencyName,
  currencySymbol,
  type Currency,
} from "@headroom/view-model/wallet-money";
import { demoWallet } from "@headroom/view-model/wallet-demo";
import { summarize, type TopUp } from "@headroom/view-model/wallet";
import { Button } from "../../ui/button.tsx";
import { Select, type SelectOption } from "../../ui/select.tsx";
import type { ViewProps } from "../props.ts";
import { AccountsTable } from "./accounts.tsx";
import { CostDialog } from "./cost-dialog.tsx";
import { RenewalsCard, TopUpsCard } from "./glance.tsx";
import { WalletSkeleton } from "./skeleton.tsx";
import { SpendByProvider } from "./spend.tsx";
import { SummaryBand } from "./summary.tsx";
import { TopUpDialog } from "./topup-dialog.tsx";
import { TopUpsSection } from "./topups.tsx";
import "../../ui/glance-card.css";
import "./wallet.css";

/** "INR" with "₹ · Indian rupee" beside it. */
const currencyOptions: readonly SelectOption<Currency>[] = currencies.map((currency) => ({
  value: currency,
  label: currency,
  meta: `${currencySymbol(currency)} · ${currencyName(currency)}`,
}));

/**
 * Wallet: what the owner pays for each account, in money. Subscription costs, top-ups and the display currency
 * are entered by the owner and saved on the server, so every browser shows the same Wallet; usage spend comes
 * from the provider's own figures, and exchange rates come from the server. An account with no cost is Not set,
 * never zero.
 */
export function WalletPage(props: ViewProps) {
  const { connections, providerOrder, failed, stale, reload } = props.overview;
  const prefs = useDevicePrefs();
  const now = useNow();
  const rates = useExchangeRates();
  const [retrying, setRetrying] = useState(false);
  const [costFor, setCostFor] = useState<string | null>(null);
  /**
   * The top-up dialog: closed (null), or open to add one on an account (its id) or on the first one (null id), or
   * to edit `editing`.
   */
  const [topUpFor, setTopUpFor] = useState<{
    readonly connectionId: string | null;
    readonly editing: TopUp | null;
  } | null>(null);

  // Demo Mode keeps its own book in memory, so its edits never reach the saved one.
  const wallet = useWallet(
    prefs.demo && connections !== null
      ? {
          key: `${prefs.demoSeed}:${prefs.demoAnchor}`,
          make: () => demoWallet(prefs.demoSeed, connections, prefs.demoAnchor),
        }
      : null,
  );
  const { book } = wallet;

  const retry = (): void => {
    setRetrying(true);
    void Promise.all([reload(), wallet.reload()]).finally(() => setRetrying(false));
  };

  if (connections === null) {
    return failed ? (
      <LoadFailed stale={false} busy={retrying} onRetry={retry} />
    ) : (
      <WalletSkeleton />
    );
  }
  if (wallet.loadFailed) return <LoadFailed stale={false} busy={retrying} onRetry={retry} />;
  if (!wallet.loaded) return <WalletSkeleton />;
  if (connections.length === 0) {
    return (
      <div className="reveal">
        <NoAccounts />
      </div>
    );
  }

  const today = localDay(now);
  const summary = summarize(
    connections,
    providerOrder,
    book,
    rates.perUsd,
    // `summarize` reads its day in UTC; midnight UTC of the owner's local day makes "today" and "this month" match
    // the dates the dialogs fill in.
    Date.parse(`${today}T00:00:00Z`),
    typeof navigator === "undefined" ? "en-US" : navigator.language,
  );
  const display = summary.currency;
  const editing = summary.providers
    .flatMap((group) => group.accounts)
    .find((account) => account.connection.id === costFor);

  return (
    <div className="reveal w-page">
      {stale ? <LoadFailed stale busy={retrying} onRetry={retry} /> : null}
      <div className="w-tools">
        <h1 className="w-title">Wallet</h1>
        <div className="w-segs">
          <Select
            label="Currency"
            hideLabel
            size="sm"
            value={display}
            options={currencyOptions}
            onChange={(next) => void wallet.setDisplayCurrency(next)}
          />
          <Button
            variant="primary"
            size="sm"
            icon={<PlusIcon />}
            onClick={() => setTopUpFor({ connectionId: null, editing: null })}
          >
            Add Top-Up
          </Button>
        </div>
      </div>
      <SummaryBand
        summary={summary}
        connections={connections}
        onSetCost={setCostFor}
        onEditTopUp={(topUp) => setTopUpFor({ connectionId: topUp.connectionId, editing: topUp })}
      />
      <div className="w-glance">
        <SpendByProvider summary={summary} />
        <div className="w-side">
          <TopUpsCard summary={summary} />
          <RenewalsCard summary={summary} connections={connections} />
        </div>
      </div>
      <AccountsTable
        groups={summary.providers}
        onEdit={setCostFor}
        onAddTopUp={(connectionId) => setTopUpFor({ connectionId, editing: null })}
      />
      <TopUpsSection
        topUps={summary.topUps}
        connections={connections}
        onRemove={wallet.removeTopUp}
        onEdit={(topUp) => setTopUpFor({ connectionId: topUp.connectionId, editing: topUp })}
      />
      <CostDialog
        account={editing ?? null}
        defaultCurrency={display}
        onSave={wallet.setCost}
        onClose={() => setCostFor(null)}
      />
      <TopUpDialog
        open={topUpFor !== null}
        connections={connections}
        providerOrder={providerOrder}
        connectionId={topUpFor?.connectionId ?? null}
        defaultCurrency={display}
        today={today}
        editing={topUpFor?.editing ?? null}
        onAdd={wallet.addTopUp}
        onSave={wallet.updateTopUp}
        onClose={() => setTopUpFor(null)}
      />
    </div>
  );
}
