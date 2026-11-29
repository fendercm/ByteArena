"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useState } from "react";
import { useAuth } from "@/components/AuthProvider";
import Brand from "@/components/Brand";
import DiscordLink from "@/components/DiscordLink";
import HeaderAccount from "@/components/HeaderAccount";
import MyTeamLink from "@/components/MyTeamLink";
import { discordLoginUrl } from "@/lib/auth";

// Какой пункт меню подсветить на текущей странице
export function navSection(pathname) {
  if (pathname === "/tournaments/new" || pathname.endsWith("/manage")) return "organizer";
  if (pathname === "/my-team" || pathname.startsWith("/teams/") || pathname.startsWith("/users/"))
    return "team";
  if (
    pathname === "/" ||
    pathname.startsWith("/tournaments/") ||
    pathname.startsWith("/matches/")
  ) {
    return "tournaments";
  }
  return null;
}

function NavLinks({ section, className, onNavigate }) {
  const props = (name) => ({
    className: `${className}${section === name ? " is-active" : ""}`,
    "aria-current": section === name ? "page" : undefined,
    onClick: onNavigate,
  });
  return (
    <>
      <Link href="/" {...props("tournaments")}>
        Турниры
      </Link>
      <MyTeamLink {...props("team")} />
      <Link href="/tournaments/new" {...props("organizer")}>
        Организатор
      </Link>
    </>
  );
}

function MobileAccount() {
  const { user, loading, logout } = useAuth();
  if (loading) return null;
  if (!user)
    return (
      <a className="button button-secondary mobile-login" href={discordLoginUrl}>
        Войти через Discord
      </a>
    );
  return (
    <div className="mobile-account">
      <span className="mobile-account-avatar" aria-hidden="true">
        {Array.from(user.nickname)[0]?.toUpperCase() || "?"}
      </span>
      <Link href={`/users/${user.id}`} className="mobile-account-name">
        <strong>{user.nickname}</strong>
        <span className="muted">Мой профиль</span>
      </Link>
      <button type="button" className="button button-secondary button-small" onClick={logout}>
        Выйти
      </button>
    </div>
  );
}

export default function Header() {
  const pathname = usePathname();
  const section = navSection(pathname);
  const [open, setOpen] = useState(false);

  // при переходе на другую страницу меню закрывается
  useEffect(() => setOpen(false), [pathname]);

  return (
    <header className="site-header">
      <div className="container header-inner">
        <Brand />
        <nav className="main-nav" aria-label="Основная навигация">
          <NavLinks section={section} className="nav-link" />
        </nav>
        <div className="header-actions">
          <DiscordLink className="discord-nav">Discord</DiscordLink>
          <HeaderAccount />
        </div>
        <button
          type="button"
          className="menu-button"
          aria-label={open ? "Закрыть меню" : "Открыть меню"}
          aria-expanded={open}
          aria-controls="mobile-menu"
          onClick={() => setOpen((value) => !value)}
        >
          <svg width="20" height="20" viewBox="0 0 20 20" aria-hidden="true">
            <path
              d={open ? "M5 5l10 10M15 5L5 15" : "M3 6h14M3 10h14M3 14h14"}
              fill="none"
              stroke="currentColor"
              strokeWidth="2"
              strokeLinecap="round"
            />
          </svg>
        </button>
      </div>
      {open && (
        <nav id="mobile-menu" className="mobile-menu" aria-label="Основная навигация">
          <div className="mobile-menu-links">
            <NavLinks section={section} className="mobile-link" onNavigate={() => setOpen(false)} />
            <DiscordLink className="mobile-link mobile-link-small">Наш Discord ↗</DiscordLink>
          </div>
          <Link href="/tournaments/new" className="button mobile-create">
            + Создать турнир
          </Link>
          <MobileAccount />
        </nav>
      )}
    </header>
  );
}
