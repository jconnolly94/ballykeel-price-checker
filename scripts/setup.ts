import { databaseFile, openDatabase } from "../src/server/database";
import { addDemoAccounts } from "./demo-accounts";

async function setup() {
  const db = openDatabase(databaseFile);
  try {
    const added = await addDemoAccounts(db);
    console.log(`Local database ready. Added ${added} demo accounts. See README.md for logins.`);
  } finally {
    db.close();
  }
}

setup().catch((error) => {
  console.error("Could not set up the demo.", error);
  process.exitCode = 1;
});
