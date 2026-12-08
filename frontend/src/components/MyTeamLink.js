"use client";

import Link from "next/link";
import { useAuth } from "@/components/AuthProvider";

// props (className, aria-current, onClick) передаются ссылке как есть: шапка и мобильное меню
// оформляют её по-своему
export default function MyTeamLink({ children = "Моя команда", ...props }) {
  const { loading } = useAuth();

  // Пока проверяем вход, ссылка никуда не ведёт, чтобы не запустить вход повторно.
  if (loading)
    return (
      <a aria-disabled="true" {...props}>
        {children}
      </a>
    );

  return (
    <Link href="/my-team" {...props}>
      {children}
    </Link>
  );
}
