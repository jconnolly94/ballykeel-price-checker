import { requireAccount } from "../../server/web-session";
import { AccountHeader } from "../account-header";

export default async function GaragePage() {
  const garage = await requireAccount("garage");
  return (
    <>
      <AccountHeader name={garage.displayName} />
      <main className="container workspace">
        <p className="eyebrow">Trade account</p>
        <h1>Parts &amp; prices</h1>
      </main>
    </>
  );
}
