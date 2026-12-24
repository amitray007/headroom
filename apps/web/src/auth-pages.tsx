import { useId, useState, type FormEvent, type ReactNode } from "react";

import { api } from "./api.ts";
import { authClient } from "./auth.ts";
import { authErrorMessage } from "./lib/account-auth.ts";
import "./auth-pages.css";
import { messageOf, useLoad } from "./lib/load.ts";
import { AlertIcon, FingerprintIcon } from "./icons.tsx";
import { Button } from "./ui/button.tsx";
import { EmptyState } from "./ui/empty-state.tsx";
import { Lockup } from "./ui/lockup.tsx";
import { PasswordField } from "./ui/password-field.tsx";
import { PasswordStrength } from "./ui/password-strength.tsx";
import { LoadingNote, Sk } from "./ui/skeleton.tsx";

/** Signing in changes the session; the app then shows the dashboard at the root. */
function openDashboard(): void {
  // A pairing page stays where it is: it now shows the signed-in step.
  if (!window.location.hash.startsWith("#/pair/")) window.location.hash = "#/";
}

/** The centred page: logo, then one card. */
export function AuthFrame(props: {
  readonly title: string;
  readonly note?: string;
  readonly children?: ReactNode;
}) {
  return (
    <main className="auth">
      <Lockup />
      <section className="panel auth-card" aria-labelledby="auth-title">
        <h1 id="auth-title">{props.title}</h1>
        {props.note === undefined ? null : <p className="secondary">{props.note}</p>}
        {props.children}
      </section>
    </main>
  );
}

/** The sign-in card in its final layout. Shown while the session or the owner check is pending. */
export function AuthSkeleton() {
  return (
    <main className="auth" aria-busy="true">
      <LoadingNote>Loading</LoadingNote>
      <Lockup />
      <section className="panel auth-card" aria-hidden="true">
        <h1 className="sk-slot">
          <Sk kind="title" width={96} />
        </h1>
        <div className="auth-form">
          {[0, 1].map((index) => (
            <div key={index} className="sk-field">
              <Sk width={index === 0 ? 72 : 64} />
              <Sk className="sk-input" />
            </div>
          ))}
          <Sk className="sk-button" />
        </div>
        <div className="auth-or">
          <span>or</span>
        </div>
        <Sk className="sk-button" />
      </section>
    </main>
  );
}

/** Headroom could not be reached, or refused to answer: a centred tile with plain words and Try Again. */
export function Unreachable(props: {
  readonly task: string;
  /** HTTP status of the failure, when the server answered. */
  readonly status: number | null;
  readonly busy: boolean;
  readonly onRetry: () => void;
}) {
  const limited = props.status === 429;
  return (
    <main className="auth">
      <Lockup />
      <EmptyState
        icon={<AlertIcon />}
        title={limited ? "Too Many Attempts" : "Cannot Reach Headroom"}
        actions={
          <Button busy={props.busy} busyLabel="Trying" onClick={props.onRetry}>
            Try Again
          </Button>
        }
      >
        {limited
          ? "Too many attempts. Wait a minute, then try again."
          : `Headroom could not ${props.task}. Check that it is running and try again.`}
      </EmptyState>
    </main>
  );
}

function Field(props: {
  readonly name: string;
  readonly label: string;
  readonly type?: string;
  readonly autoComplete: string;
  readonly minLength?: number;
}) {
  const id = useId();
  return (
    <div className="field">
      <label htmlFor={id}>{props.label}</label>
      <input
        id={id}
        name={props.name}
        type={props.type ?? "text"}
        autoComplete={props.autoComplete}
        minLength={props.minLength}
        required
      />
    </div>
  );
}

function ErrorLine(props: { readonly message: string | null }) {
  return props.message === null ? null : (
    <p className="auth-error" role="alert">
      {props.message}
    </p>
  );
}

/** Names the right address. The form stays, because reading can still work here. */
function WrongAddress(props: { readonly address: string | null }) {
  return props.address === null ? null : (
    <p className="auth-error">
      Headroom does not accept this address. Open <a href={props.address}>{props.address}</a>{" "}
      instead.
    </p>
  );
}

function SetupForm(props: {
  readonly minPassword: number;
  readonly minUsername: number;
  readonly expectedAddress: string | null;
  /** The code of a Mac waiting to connect: the owner can allow it in the same step. */
  readonly pairing: string | null;
}) {
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [password, setPassword] = useState("");

  async function submit(event: FormEvent<HTMLFormElement>): Promise<void> {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    const text = (name: string): string => {
      const value = form.get(name);
      return typeof value === "string" ? value : "";
    };
    setBusy(true);
    setError(null);
    try {
      const result = await authClient.signUp.email({
        name: text("name"),
        email: text("email"),
        username: text("username"),
        password: text("password"),
      });
      if (result.error) setError(authErrorMessage(result.error));
      else {
        // The pairing page shows the outcome, so a failed or late approval needs no message here.
        if (props.pairing !== null && form.get("pair") === "on") {
          await api.decidePairing(props.pairing, "approve").catch(() => undefined);
        }
        openDashboard();
      }
    } catch (cause) {
      setError(messageOf(cause));
    } finally {
      setBusy(false);
    }
  }

  return (
    <AuthFrame title="Set Up Headroom" note="Create the owner account. Only one account can exist.">
      <WrongAddress address={props.expectedAddress} />
      <form className="auth-form" onSubmit={(event) => void submit(event)}>
        <Field name="name" label="Name" autoComplete="name" />
        <Field name="email" label="Email" type="email" autoComplete="email" />
        <Field
          name="username"
          label="Username"
          autoComplete="username"
          minLength={props.minUsername}
        />
        <PasswordStrength
          name="password"
          label="Password"
          autoComplete="new-password"
          minimum={props.minPassword}
          minLength={props.minPassword}
          value={password}
          onChange={(event) => setPassword(event.currentTarget.value)}
          required
        />
        {props.pairing === null ? null : (
          <label className="pair-check">
            <input type="checkbox" name="pair" defaultChecked />
            Connect Headroom for Mac, code {props.pairing}. It can read usage only.
          </label>
        )}
        <ErrorLine message={error} />
        <Button type="submit" variant="primary" busy={busy} busyLabel="Creating Account">
          Create Account
        </Button>
      </form>
    </AuthFrame>
  );
}

function SignInForm(props: { readonly expectedAddress: string | null }) {
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState<"password" | "passkey" | null>(null);

  async function submit(event: FormEvent<HTMLFormElement>): Promise<void> {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    const username = form.get("username");
    const password = form.get("password");
    if (typeof username !== "string" || typeof password !== "string") return;
    setBusy("password");
    setError(null);
    try {
      const result = await authClient.signIn.username({ username, password });
      if (result.error) setError(authErrorMessage(result.error));
      else openDashboard();
    } catch (cause) {
      setError(messageOf(cause));
    } finally {
      setBusy(null);
    }
  }

  async function passkey(): Promise<void> {
    setBusy("passkey");
    setError(null);
    try {
      const result = await authClient.signIn.passkey();
      if (result.error) setError(authErrorMessage(result.error));
      else openDashboard();
    } catch (cause) {
      setError(messageOf(cause));
    } finally {
      setBusy(null);
    }
  }

  return (
    <AuthFrame title="Sign In">
      <WrongAddress address={props.expectedAddress} />
      <form className="auth-form" onSubmit={(event) => void submit(event)}>
        <Field name="username" label="Username" autoComplete="username webauthn" />
        <PasswordField name="password" label="Password" autoComplete="current-password" required />
        <ErrorLine message={error} />
        <Button
          type="submit"
          variant="primary"
          busy={busy === "password"}
          busyLabel="Signing In"
          disabled={busy !== null}
        >
          Sign In
        </Button>
      </form>
      <div className="auth-or" aria-hidden="true">
        <span>or</span>
      </div>
      <Button
        icon={<FingerprintIcon />}
        busy={busy === "passkey"}
        busyLabel="Waiting for Passkey"
        disabled={busy !== null}
        onClick={() => void passkey()}
      >
        Sign In With Passkey
      </Button>
    </AuthFrame>
  );
}

/** Shown when nobody is signed in: owner setup first, sign-in afterwards. */
export function SignedOutPage(props: { readonly pairing: string | null }) {
  const setup = useLoad(() => api.setup(window.location.origin), "setup");
  if (setup.data === null) {
    return setup.error === null ? (
      <AuthSkeleton />
    ) : (
      <Unreachable
        task="load the sign-in page"
        status={setup.status}
        busy={setup.pending}
        onRetry={setup.reload}
      />
    );
  }
  return setup.data.ownerExists ? (
    <SignInForm expectedAddress={setup.data.expectedAddress} />
  ) : (
    <SetupForm
      minPassword={setup.data.minimumPasswordLength}
      minUsername={setup.data.minimumUsernameLength}
      expectedAddress={setup.data.expectedAddress}
      pairing={props.pairing}
    />
  );
}
