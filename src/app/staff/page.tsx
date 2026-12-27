import { requireAccount } from "../../server/web-session";
import { AccountHeader } from "../account-header";

export default async function StaffPage() {
  const staff = await requireAccount("staff");
  return (
    <>
      <AccountHeader name={staff.displayName} />
      <main className="container workspace">
        <p className="eyebrow">Staff</p>
        <h1>Catalogue management</h1>
      </main>
    </>
  );
}
