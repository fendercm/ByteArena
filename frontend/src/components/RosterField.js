"use client";

import { useEffect, useState } from "react";
import Image from "next/image";
import TeamAvatar from "@/components/TeamAvatar";
import { api } from "@/lib/api";
import "./roster-field.css";

const AVATAR_PX = { sm: 34, md: 40 };

// Аватарка Discord, а если её нет или она не загрузилась — буквы ника.
// size — как у TeamAvatar: "sm" (34px) или "md" (40px)
export function PlayerAvatar({ player, size = "sm" }) {
  const [failed, setFailed] = useState(null);
  return player.avatar_url && player.avatar_url !== failed ? (
    <span className={`avatar avatar-${size}`} aria-hidden="true">
      <Image
        src={player.avatar_url}
        alt=""
        width={AVATAR_PX[size]}
        height={AVATAR_PX[size]}
        unoptimized
        onError={() => setFailed(player.avatar_url)}
      />
    </span>
  ) : (
    <TeamAvatar name={player.nickname} size={size} />
  );
}

// Поле игрока: ник с подсказками игроков сайта. Выбранный игрок — «на сайте»,
// введённый вручную — «не на сайте», такого игрока можно будет привязать позже
export default function RosterField({
  id,
  label,
  member,
  onChange,
  error,
  captainId,
  required,
  registeredOnly = false,
}) {
  const query = member.nickname.trim();
  const [search, setSearch] = useState(null);
  const [active, setActive] = useState(false);

  useEffect(() => {
    if (!active || member.player || query.length < 2) return;
    const controller = new AbortController();
    const timer = setTimeout(async () => {
      try {
        const players = await api.searchUsers(query, controller.signal);
        if (!controller.signal.aborted) {
          setSearch({ query, players: players.filter((player) => player.id !== captainId) });
        }
      } catch {
        if (!controller.signal.aborted) setSearch({ query, unavailable: true });
      }
    }, 300);
    return () => {
      clearTimeout(timer);
      controller.abort();
    };
  }, [active, captainId, member.player, query]);

  const result =
    active && !member.player && query.length >= 2 && search?.query === query ? search : null;
  const open = Boolean(result?.players);
  const listId = `${id}-list`;

  return (
    <div
      className="field roster-field"
      onBlur={(event) => {
        if (!event.currentTarget.contains(event.relatedTarget)) setActive(false);
      }}
    >
      <label htmlFor={id}>{label}</label>
      <div className={`roster-input${open ? " is-open" : ""}${error ? " is-invalid" : ""}`}>
        {member.player ? (
          <PlayerAvatar player={member.player} />
        ) : query ? (
          <TeamAvatar name={query} size="sm" dashed />
        ) : null}
        <input
          id={id}
          value={member.nickname}
          role="combobox"
          aria-expanded={open}
          aria-controls={open ? listId : undefined}
          aria-autocomplete="list"
          onFocus={() => setActive(true)}
          onChange={(event) => {
            setSearch(null);
            setActive(true);
            onChange({ nickname: event.target.value, player: null });
          }}
          onKeyDown={(event) => {
            if (event.key === "Escape") setActive(false);
          }}
          aria-invalid={Boolean(error)}
          aria-describedby={error ? `${id}-error` : undefined}
          autoComplete="off"
          required={required}
        />
        {member.player ? (
          <span className="roster-status is-online">на сайте</span>
        ) : query ? (
          <span className="roster-status">не на сайте</span>
        ) : null}
      </div>
      {open && (
        <ul id={listId} className="roster-suggestions" aria-label={`Подсказки: ${label}`}>
          {result.players.map((player) => (
            <li key={player.id}>
              <button
                type="button"
                onClick={() => {
                  onChange({ nickname: player.nickname, player });
                  setActive(false);
                  document.getElementById(id)?.focus();
                }}
              >
                <PlayerAvatar player={player} />
                <span className="roster-suggestion-name">{player.nickname}</span>
                <span className="muted">{player.team ? player.team.name : "без команды"}</span>
              </button>
            </li>
          ))}
          {registeredOnly && !result.players.length && (
            <li className="muted">
              Игрок не найден. Он должен сначала войти на ByteArena через Discord.
            </li>
          )}
          {!registeredOnly && (
            <li>
              <button
                type="button"
                className="roster-suggestion-manual"
                onClick={() => {
                  setActive(false);
                  document.getElementById(id)?.focus();
                }}
              >
                Добавить «{query}» без профиля на сайте
              </button>
            </li>
          )}
        </ul>
      )}
      {result?.unavailable && <p className="muted">Поиск недоступен. Можно ввести ник вручную.</p>}
      {error && (
        <p className="field-error" id={`${id}-error`}>
          {error}
        </p>
      )}
    </div>
  );
}
