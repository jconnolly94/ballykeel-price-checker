import "./part-lookup.css";

const money = new Intl.NumberFormat("en-IE", { style: "currency", currency: "EUR" });

export function PartSearch({ action, term }: { action: string; term: string }) {
  return (
    <form action={action} method="get" role="search">
      <label htmlFor="part-search">Search by part number or description</label>
      <div className="search-bar">
        <input id="part-search" type="search" name="q" defaultValue={term}
          placeholder="e.g. FLT-0310 or Toyota" autoComplete="off"
          autoCapitalize="none" spellCheck={false} enterKeyHint="search" />
        <button type="submit" className="primary">
          <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor"
            strokeWidth="2.4" strokeLinecap="round" aria-hidden="true">
            <circle cx="10" cy="10" r="7" /><path d="m15 15 6 6" />
          </svg>
          Search
        </button>
      </div>
    </form>
  );
}

type ResultProps = {
  partNumber: string;
  description: string;
  priceCents: number;
  stock: boolean | number;
};

export function PartResult({ partNumber, description, priceCents, stock }: ResultProps) {
  const inStock = typeof stock === "number" ? stock > 0 : stock;
  let availability = inStock ? "In stock" : "Out of stock";
  if (typeof stock === "number") {
    availability = inStock ? stock.toLocaleString("en-IE") + " in stock" : "Out of stock (0)";
  }
  return (
    <li>
      <div className="part">
        <strong>{partNumber}</strong>
        <p>{description}</p>
      </div>
      <span className={inStock ? "available" : "unavailable"}>
        <svg width="20" height="20" viewBox="0 0 20 20" aria-hidden="true">
          <circle cx="10" cy="10" r="10" fill="currentColor" />
          <path d={inStock ? "m5 10 3 3 7-7" : "M5 10h10"} fill="none" stroke="white" strokeWidth="2" />
        </svg>
        {availability}
      </span>
      <div className="trade-price">
        <strong>{money.format(priceCents / 100)}</strong> ex VAT
      </div>
    </li>
  );
}
