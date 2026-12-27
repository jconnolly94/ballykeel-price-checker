import { requireAccount } from "../../server/web-session";
import { AccountHeader } from "../account-header";
import { PartsImport } from "./parts-import";
import "./import.css";

export default async function StaffPage() {
  const staff = await requireAccount("staff");
  return (
    <>
      <AccountHeader name={staff.displayName} />
      <main className="container workspace">
        <PartsImport />
      </main>
    </>
  );
}
