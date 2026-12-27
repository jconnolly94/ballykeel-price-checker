"use server";

import { cookies } from "next/headers";
import { redirect, RedirectType } from "next/navigation";
import { getSessionAccount, signIn, signOut } from "../server/sessions";
import { getDb, homeFor, sessionCookie } from "../server/web-session";

type SignInError = { username: string; error: string };

export async function login(_previous: SignInError | null, form: FormData): Promise<SignInError> {
  const username = form.get("username");
  const password = form.get("password");
  if (typeof username !== "string" || typeof password !== "string" || !username.trim() || !password) {
    return { username: "", error: "Enter your username and password." };
  }

  const db = getDb();
  const result = await signIn(db, username, password);
  if (!result.ok) return { username: username.trim(), error: result.error };

  const account = getSessionAccount(db, result.token);
  if (!account) return { username: "", error: "Please sign in again." };

  const jar = await cookies();
  // A second sign-in in this browser replaces its previous session.
  signOut(db, jar.get(sessionCookie)?.value);
  jar.set(sessionCookie, result.token, {
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
    expires: new Date(result.expiresAt),
    path: "/",
  });
  redirect(homeFor(account), RedirectType.replace);
}

export async function logout() {
  const jar = await cookies();
  signOut(getDb(), jar.get(sessionCookie)?.value);
  jar.delete(sessionCookie);
  redirect("/", RedirectType.replace);
}
