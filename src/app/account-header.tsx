import { logout } from "./auth-actions";
import { Brand } from "./brand";

export function AccountHeader({ name }: { name: string }) {
  return (
    <header className="top-bar">
      <div className="container">
        <Brand />
        <div className="account">
          <span>{name}</span>
          <form action={logout}><button type="submit">Sign out</button></form>
        </div>
      </div>
    </header>
  );
}
