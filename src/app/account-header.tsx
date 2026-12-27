import { logout } from "./auth-actions";
import { Brand } from "./brand";

type Props = { name: string; staffPage?: "parts" | "catalogue" | "levels" };

export function AccountHeader({ name, staffPage }: Props) {
  return (
    <header className="top-bar">
      <div className="container">
        <Brand />
        {staffPage && (
          <nav className="staff-nav" aria-label="Staff">
            <a href="/staff" aria-current={staffPage === "parts" ? "page" : undefined}>Parts import</a>
            <a href="/staff/catalogue" aria-current={staffPage === "catalogue" ? "page" : undefined}>Catalogue</a>
            <a href="/staff/garages" aria-current={staffPage === "levels" ? "page" : undefined}>Price levels</a>
          </nav>
        )}
        <div className="account">
          <span>{name}</span>
          <form action={logout}><button type="submit">Sign out</button></form>
        </div>
      </div>
    </header>
  );
}
