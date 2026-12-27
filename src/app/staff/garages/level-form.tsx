"use client";

import { useActionState, useState } from "react";
import type { Garage } from "../../../server/garage-levels";
import { saveLevel } from "./level-action";

type Props = {
  garage: Garage;
  options: { level: string; label: string }[];
};

export function LevelForm({ garage, options }: Props) {
  const [feedback, submit, pending] = useActionState(saveLevel, null);
  const [choice, setChoice] = useState<string>(garage.priceLevel);
  const changed = choice !== garage.priceLevel;
  const saved = feedback && "saved" in feedback && feedback.saved === garage.priceLevel;

  return (
    // The form action resets native controls after saving. Keep the controlled selection visible.
    <form action={submit} aria-label={garage.displayName} onReset={(event) => event.preventDefault()}>
      <input type="hidden" name="garageId" value={garage.id} />
      <div>
        <label htmlFor={"level-" + garage.id}>{garage.displayName}</label>
        <p aria-live="polite">
          {!changed && saved ? <strong>Saved · {garage.priceLevel}</strong> : "Current level · " + garage.priceLevel}
        </p>
      </div>
      <select id={"level-" + garage.id} name="priceLevel" value={choice}
        onChange={(event) => setChoice(event.target.value)} disabled={pending}>
        {options.map(({ level, label }) => <option key={level} value={level}>{label}</option>)}
      </select>
      <button className="primary" type="submit" disabled={!changed || pending}
        aria-label={"Save price level for " + garage.displayName}>
        {pending ? "Saving…" : "Save"}
      </button>
      {feedback && "error" in feedback && <p className="error" role="alert">{feedback.error}</p>}
    </form>
  );
}
