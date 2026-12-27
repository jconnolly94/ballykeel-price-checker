import "server-only";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { databaseFile, openDatabase } from "./database";
import { getSessionAccount, type SessionAccount } from "./sessions";

export const sessionCookie = "ballykeel_session";
let database: ReturnType<typeof openDatabase> | undefined;

export function getDb() {
  database ??= openDatabase(databaseFile);
  return database;
}

export async function sessionToken() {
  return (await cookies()).get(sessionCookie)?.value;
}

export async function currentAccount() {
  const token = await sessionToken();
  return getSessionAccount(getDb(), token);
}

export function homeFor(account: SessionAccount) {
  return account.role === "staff" ? "/staff" : "/garage";
}

export async function requireAccount(role: SessionAccount["role"]) {
  const account = await currentAccount();
  if (!account) redirect("/");
  if (account.role !== role) redirect(homeFor(account));
  return account;
}
