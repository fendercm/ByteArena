import Link from "next/link";
import DiscordLink from "@/components/DiscordLink";

export default function Footer() {
  return (
    <footer className="site-footer">
      <div className="container footer-inner">
        <span>
          <strong className="footer-brand">bytearena</strong> · Киберспортивные турниры
        </span>
        <span className="footer-links">
          <DiscordLink>Поддержка в Discord</DiscordLink>
          <Link href="/tournaments/new">Организаторам</Link>
        </span>
      </div>
    </footer>
  );
}
