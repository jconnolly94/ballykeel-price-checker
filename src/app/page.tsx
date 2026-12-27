import { redirect } from "next/navigation";
import { currentAccount, homeFor } from "../server/web-session";
import { Brand } from "./brand";
import { SignInForm } from "./sign-in-form";

export default async function SignInPage() {
  const account = await currentAccount();
  if (account) redirect(homeFor(account));

  return (
    <main className="sign-in-page">
      <div className="sign-in-card">
        <div className="art-panel">
          <Brand />
        </div>
        <section className="sign-in-panel">
          <p className="eyebrow">Trade portal</p>
          <h1>Sign in</h1>
          <p className="intro">Use your Ballykeel account to continue.</p>
          <SignInForm />
        </section>
      </div>
    </main>
  );
}
