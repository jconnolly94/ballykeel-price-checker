import { redirect } from "next/navigation";
import { listGarages } from "../../../server/garage-levels";
import { discountPercent } from "../../../server/search-parts";
import { priceLevels } from "../../../server/sessions";
import { getDb, requireAccount, sessionToken } from "../../../server/web-session";
import { AccountHeader } from "../../account-header";
import { LevelForm } from "./level-form";
import "./levels.css";

const options = priceLevels.map((level) => ({
  level,
  label: level + " · " + discountPercent[level] + "% off",
}));

export default async function GarageLevelsPage() {
  const staff = await requireAccount("staff");
  const result = listGarages(getDb(), await sessionToken());
  if (!result.ok) redirect("/");

  return (
    <>
      <AccountHeader name={staff.displayName} staffPage="levels" />
      <main className="container workspace levels">
        <p className="eyebrow">Staff · Trade accounts</p>
        <h1>Garage price levels</h1>
        <p className="intro">Save one garage at a time. Its next search will use the new discount.</p>
        {result.garages.length === 0 ? (
          <p className="intro">There are no garage accounts yet.</p>
        ) : (
          <ul className="garage-list">
            {result.garages.map((garage) => (
              <li key={garage.id}>
                <LevelForm garage={garage} options={options} />
              </li>
            ))}
          </ul>
        )}
      </main>
    </>
  );
}
