import Link from "next/link";

export default function Footer() {
  return (
    <footer className="site-footer">
      <div className="container footer-inner">
        <span>
          <strong className="footer-brand">bytearena</strong> · Киберспортивные турниры
        </span>
        <span className="footer-links">
          <a href="https://discord.com/users/817097863103774778" target="_blank" rel="noreferrer">
            Поддержка в Discord
          </a>
          <Link href="/tournaments/new">Организаторам</Link>
        </span>
      </div>
    </footer>
  );
}
