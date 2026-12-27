"use client";

import { useState } from "react";
import type { Garage } from "../../../server/garage-levels";
import { LevelForm } from "./level-form";

const pageSize = 10;

type Props = {
  garages: Garage[];
  options: { level: string; label: string }[];
};

export function GarageFinder({ garages, options }: Props) {
  const [query, setQuery] = useState("");
  const [offset, setOffset] = useState(0);
  const term = query.trim().toLowerCase();
  const matches = garages.filter((garage) => garage.displayName.toLowerCase().includes(term));
  const end = Math.min(offset + pageSize, matches.length);

  return (
    <>
      <div className="garage-search" role="search">
        <label htmlFor="find-garage">Find a garage</label>
        <div>
          <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor"
            strokeWidth="2.2" strokeLinecap="round" aria-hidden="true">
            <circle cx="10" cy="10" r="7" /><path d="m15 15 6 6" />
          </svg>
          <input type="search" id="find-garage" value={query} autoComplete="off"
            placeholder="Type a garage name" onChange={(event) => {
              setQuery(event.target.value);
              setOffset(0);
            }} />
        </div>
      </div>
      <div className="garage-count">
        <p role="status">
          {matches.length > pageSize && (offset + 1) + "–" + end + " of "}
          {matches.length === 0 ? "No garages found" : matches.length + (matches.length === 1 ? " garage" : " garages")}
        </p>
        {matches.length > pageSize && (
          <nav aria-label="Garage pages">
            <button disabled={offset === 0} onClick={() => setOffset(offset - pageSize)}>Previous</button>
            <button disabled={end === matches.length} onClick={() => setOffset(end)}>Next</button>
          </nav>
        )}
      </div>
      {matches.length === 0 ? (
        <p className="intro">Check the spelling or try part of the name.</p>
      ) : (
        <ul className="garage-list">
          {matches.slice(offset, end).map((garage) => (
            <li key={garage.id}>
              <LevelForm garage={garage} options={options} />
            </li>
          ))}
        </ul>
      )}
    </>
  );
}
