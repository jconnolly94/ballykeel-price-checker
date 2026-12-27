import { redirect } from "next/navigation";
import { lastImport } from "../../server/undo-import";
import { getDb, requireAccount, sessionToken } from "../../server/web-session";
import { AccountHeader } from "../account-header";
import { PartsImport } from "./parts-import";
import "./import.css";

export default async function StaffPage() {
  const staff = await requireAccount("staff");
  const history = lastImport(getDb(), await sessionToken());
  if (!history.ok) redirect("/");
  return (
    <>
      <AccountHeader name={staff.displayName} staffPage="parts" />
      <main className="container workspace">
        <PartsImport last={history.last} />
      </main>
    </>
  );
}
