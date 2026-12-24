import { useId } from "react";

import { BrandMark, DotsIcon, PencilIcon, PlusIcon } from "../../icons.tsx";
import { accountName, planLabel, providerName } from "@headroom/view-model/labels";
import { dayLabel } from "@headroom/view-model/wallet-dates";
import { presentPanel } from "@headroom/view-model/present";
import { formatMoney } from "@headroom/view-model/wallet-money";
import {
  bankedText,
  creditBalanceText,
  type WalletAccount,
  type WalletProvider,
} from "@headroom/view-model/wallet";

import { useNow } from "../../lib/now.ts";
import { useSettings } from "../../lib/settings.tsx";
import { usePhone } from "../../lib/use-phone.ts";
import { Breakable } from "../../ui/breakable.tsx";
import { Button } from "../../ui/button.tsx";
import { Menu, MenuItem } from "../../ui/menu.tsx";
import { Pill } from "../../ui/pill.tsx";
import { headlineOf, RowLimit } from "../detailed/limit.tsx";
import { figureText, originalNote } from "./amount.ts";

/** What the account costs per month: a price, Free, Included, or Not Set. */
function CostCell(props: { readonly account: WalletAccount }) {
  const { cost, monthly, billed } = props.account;
  if (cost === null) return <span className="w-unset">Not Set</span>;
  if (cost.kind === "free") return <Pill tone="quiet">Free</Pill>;
  if (cost.kind === "included") {
    return (
      <span className="w-included">
        <Pill tone="quiet">Included</Pill>
        <span className="muted">with {cost.includedWith}</span>
      </span>
    );
  }
  if (monthly === null || billed === null) return null;
  const yearly = cost.cycle === "annual" ? (billed.original ?? billed.shown) : null;
  const notes: string[] = [];
  // No rate: say so. A yearly plan names its yearly price; a monthly one names what it was converted from.
  if (monthly.shown === null) notes.push(originalNote(monthly) ?? "");
  if (yearly !== null) notes.push(`${formatMoney(yearly)} / year`);
  else if (monthly.shown !== null) notes.push(originalNote(monthly, " billed") ?? "");
  return (
    <span className="w-cost">
      <span className="w-figure num">{figureText(monthly)}</span>
      {notes
        .filter((note) => note !== "")
        .map((note) => (
          <span key={note} className="muted num">
            {note}
          </span>
        ))}
    </span>
  );
}

/** Usage spend the provider reports: the figure alone, with what it is in the tooltip. */
function SpendCell(props: { readonly account: WalletAccount }) {
  const { usageSpend } = props.account;
  if (usageSpend === null) return null;
  const note = originalNote(usageSpend);
  return (
    <span className="w-cost" title={usageSpend.label}>
      <span className="w-figure num">{figureText(usageSpend)}</span>
      {note === null ? null : <span className="muted num">{note}</span>}
    </span>
  );
}

/**
 * The provider credits the account holds, in the provider's own unit and never converted to money: the balance,
 * then banked resets beneath it. A dash when the provider reports none.
 */
function CreditsCell(props: { readonly account: WalletAccount }) {
  const { credits } = props.account;
  if (credits === null) return <span className="muted">—</span>;
  const { balance, resets } = credits;
  return (
    <span className="w-cost">
      {balance === null ? null : <span className="w-figure num">{creditBalanceText(balance)}</span>}
      {resets === null ? null : (
        <span className={balance === null ? "w-figure num" : "muted num"}>
          {bankedText(resets)}
        </span>
      )}
    </span>
  );
}

/**
 * The account's tightest current limit, as the Detailed view shows it. Unknown shows a dash, never zero. A credit
 * balance is not repeated here: it has its own Credits column.
 */
function UsedCell(props: { readonly account: WalletAccount }) {
  const { connection } = props.account;
  const now = useNow();
  const headline = headlineOf(connection, presentPanel(connection, now).cells, now);
  if (headline.kind === "balance") return <span className="muted">—</span>;
  return <RowLimit headline={headline} />;
}

function AccountRow(props: {
  readonly account: WalletAccount;
  readonly usedLabel: string;
  readonly onEdit: () => void;
  readonly onAddTopUp: () => void;
}) {
  const { account } = props;
  const { connection, nextRenewal } = account;
  const name = accountName(connection);
  const plan = planLabel(connection.plan);
  return (
    <li className="w-row">
      <div className="w-who">
        <span className="w-name">
          {name}
          {plan === null ? null : (
            <span className="plan">
              <span className="sep" aria-hidden="true">
                ·
              </span>
              <wbr />
              {plan}
            </span>
          )}
        </span>
        {connection.identity === null ? null : (
          <span className="w-sub who">
            <Breakable text={connection.identity} />
          </span>
        )}
      </div>
      <div className="w-col w-c-cost" data-label="Cost / Month">
        <CostCell account={account} />
      </div>
      <div className="w-col w-c-used" data-label={props.usedLabel}>
        <UsedCell account={account} />
      </div>
      <div className="w-col w-c-renew" data-label="Renews">
        {nextRenewal === null ? (
          <span className="muted">—</span>
        ) : (
          <span>{dayLabel(nextRenewal)}</span>
        )}
      </div>
      <div className="w-col w-c-spend" data-label="Usage Spend">
        <SpendCell account={account} />
      </div>
      <div className="w-col w-c-credits" data-label="Credits">
        <CreditsCell account={account} />
      </div>
      <div className="w-act">
        {account.cost === null ? (
          <Button variant="quiet" size="sm" onClick={props.onEdit}>
            Set Cost
          </Button>
        ) : (
          <Button
            variant="quiet"
            size="sm"
            aria-label={`Edit cost of ${name}`}
            onClick={props.onEdit}
          >
            <PencilIcon />
          </Button>
        )}
        <Button
          variant="quiet"
          size="sm"
          aria-label={`Add top-up for ${name}`}
          title="Add Top-Up"
          onClick={props.onAddTopUp}
        >
          <PlusIcon />
        </Button>
      </div>
    </li>
  );
}

/**
 * An account on a phone: who and what it costs on one line, then the facts that exist in one quiet line. Its two
 * actions open as a sheet. The used share is left out here; the Accounts tab has it.
 */
function PhoneRow(props: {
  readonly account: WalletAccount;
  readonly onEdit: () => void;
  readonly onAddTopUp: () => void;
}) {
  const { account } = props;
  const { connection, nextRenewal, usageSpend, credits } = account;
  const plan = planLabel(connection.plan);
  const facts = [
    nextRenewal === null ? null : `Renews ${dayLabel(nextRenewal)}`,
    usageSpend === null ? null : `${figureText(usageSpend)} usage`,
    credits === null || credits.balance === null ? null : creditBalanceText(credits.balance),
    credits === null || credits.resets === null ? null : bankedText(credits.resets),
  ].filter((fact) => fact !== null);
  return (
    <li className="w-prow">
      <div className="w-who">
        <span className="w-name">
          {accountName(connection)}
          {plan === null ? null : <span className="plan">{` · ${plan}`}</span>}
        </span>
        {connection.identity === null ? null : (
          <span className="w-sub who">
            <Breakable text={connection.identity} />
          </span>
        )}
      </div>
      <CostCell account={account} />
      <Menu
        variant="row"
        label={`Actions for ${accountName(connection)}`}
        trigger={<DotsIcon />}
        triggerClassName="btn quiet sm kebab"
      >
        <MenuItem icon={<PencilIcon />} onSelect={props.onEdit}>
          {account.cost === null ? "Set Cost" : "Edit Cost"}
        </MenuItem>
        <MenuItem icon={<PlusIcon />} onSelect={props.onAddTopUp}>
          Add Top-Up
        </MenuItem>
      </Menu>
      {facts.length === 0 ? null : <p className="w-facts num">{facts.join(" · ")}</p>}
    </li>
  );
}

/** The provider's monthly subtotal: "$300 / month", or Not Set when no account has a cost. */
function Subtotal(props: { readonly group: WalletProvider }) {
  const { group } = props;
  if (group.accounts.every((account) => account.cost === null)) {
    return <span className="w-subtotal muted">Not set</span>;
  }
  return (
    <span className="w-subtotal">
      <span className="num">{formatMoney(group.monthly.money)}</span>
      <span className="muted"> / month</span>
      {group.monthly.missing > 0 ? (
        <span className="muted"> · {group.monthly.missing} left out</span>
      ) : null}
    </span>
  );
}

/** A provider's group row: mark, name, account count and the monthly subtotal. */
function GroupRow(props: { readonly group: WalletProvider }) {
  const { group } = props;
  return (
    <li className="w-group" data-accent={group.provider}>
      <BrandMark provider={group.provider} />
      <h3>{providerName(group.provider)}</h3>
      {group.accounts.length > 1 ? (
        <span className="muted">{group.accounts.length} accounts</span>
      ) : null}
      <Subtotal group={group} />
    </li>
  );
}

/**
 * Every account in one bordered table: a column header row once, then per provider a group row with its
 * subtotal followed by that provider's accounts.
 */
export function AccountsTable(props: {
  readonly groups: readonly WalletProvider[];
  readonly onEdit: (connectionId: string) => void;
  readonly onAddTopUp: (connectionId: string) => void;
}) {
  const headingId = useId();
  const phone = usePhone();
  // The limit shows as used or as left, following the owner's Limits setting; the column says which.
  const usedLabel = useSettings().settings.limitsView === "left" ? "Left" : "Used";
  return (
    <section className="provider w-accounts" aria-labelledby={headingId}>
      <header>
        <h2 id={headingId}>Accounts</h2>
      </header>
      <div className="w-card">
        <div className="w-colhead">
          <span>Account</span>
          <span>Cost / Month</span>
          <span>{usedLabel}</span>
          <span>Renews</span>
          <span>Usage Spend</span>
          <span>Credits</span>
          <span />
        </div>
        <ul className="w-rows">
          {props.groups.flatMap((group) => [
            <GroupRow key={group.provider} group={group} />,
            ...group.accounts.map((account) => {
              const row = {
                account,
                onEdit: () => props.onEdit(account.connection.id),
                onAddTopUp: () => props.onAddTopUp(account.connection.id),
              };
              return phone ? (
                <PhoneRow key={account.connection.id} {...row} />
              ) : (
                <AccountRow key={account.connection.id} usedLabel={usedLabel} {...row} />
              );
            }),
          ])}
        </ul>
      </div>
    </section>
  );
}
