"use client";

import { useActionState, useState } from "react";
import { login } from "./auth-actions";

export function SignInForm() {
  const [failure, submit, pending] = useActionState(login, null);
  const [visible, setVisible] = useState(false);

  return (
    <form className="sign-in-form" action={submit} onSubmit={() => setVisible(false)}>
      <div>
        <label htmlFor="username">Username</label>
        <input id="username" name="username" autoComplete="username" autoCapitalize="none"
          spellCheck={false} defaultValue={failure?.username} required />
      </div>
      <div>
        <label htmlFor="password">Password</label>
        <div className="password-field">
          <input id="password" name="password" type={visible ? "text" : "password"}
            autoComplete="current-password" required />
          <button type="button" aria-controls="password" aria-label={visible ? "Hide password" : "Show password"}
            onClick={() => setVisible(!visible)}>
            {visible ? "Hide" : "Show"}
          </button>
        </div>
      </div>
      {failure && <p className="error" role="alert">{failure.error}</p>}
      <button className="primary" type="submit" disabled={pending}>
        {pending ? "Signing in…" : "Sign in"}
        <svg aria-hidden="true" width="21" height="21" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
          <path d="M4 12h16m-7-7 7 7-7 7" />
        </svg>
      </button>
    </form>
  );
}
