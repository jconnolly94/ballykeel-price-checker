"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { changeGarageLevel } from "../../../server/garage-levels";
import { getDb, sessionToken } from "../../../server/web-session";

type Feedback = { saved: string } | { error: string };

export async function saveLevel(_previous: Feedback | null, form: FormData): Promise<Feedback> {
  const result = changeGarageLevel(getDb(), await sessionToken(), {
    garageId: form.get("garageId"),
    priceLevel: form.get("priceLevel"),
  });
  if (!result.ok) {
    if (result.reason === "sign-in-required" || result.reason === "forbidden") redirect("/");
    return { error: result.error };
  }

  revalidatePath("/staff/garages");
  return { saved: result.garage.priceLevel };
}
