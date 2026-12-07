export class ApiError extends Error {
  constructor(status, detail) {
    super(typeof detail === "string" ? detail : "Проверьте заполненные поля");
    this.status = status;
    this.detail = detail;
  }
}

async function request(path, options = {}) {
  const response = await fetch(`/api${path}`, {
    credentials: "include",
    ...options,
    headers: { "Content-Type": "application/json", ...options.headers },
  });
  if (response.status === 204) return null;
  const body = await response.json().catch(() => null);
  if (!response.ok) throw new ApiError(response.status, body?.detail ?? "Сервер недоступен");
  if (body === null) throw new ApiError(502, "Сервер вернул неожиданный ответ");
  return body;
}

export const api = {
  getMe: () => request("/me"),
  logout: () => request("/auth/logout", { method: "POST" }),
  getTournaments: (signal) => request("/tournaments", { signal }),
  getTournament: (id, signal) => request(`/tournaments/${encodeURIComponent(id)}`, { signal }),

  getMatch: (id, signal) =>
    request(`/matches/${encodeURIComponent(id)}`, { signal, cache: "no-store" }),

  startTournament: (id) =>
    request(`/tournaments/${encodeURIComponent(id)}/start`, { method: "POST" }),

  setMatchResult: (id, result) =>
    request(`/matches/${encodeURIComponent(id)}/result`, {
      method: "POST",
      body: JSON.stringify(result),
    }),

  getTournamentTeams: (id, signal) =>
    request(`/tournaments/${encodeURIComponent(id)}/teams`, { signal, cache: "no-store" }),

  getMyRegistration: (id, signal) =>
    request(`/tournaments/${encodeURIComponent(id)}/my-registration`, {
      signal,
      cache: "no-store",
    }),

  getTeam: (id, signal) =>
    request(`/teams/${encodeURIComponent(id)}`, { signal, cache: "no-store" }),
  createTournament: (data) =>
    request("/tournaments", { method: "POST", body: JSON.stringify(data) }),
  searchUsers: (query, signal) =>
    request(`/users/search?${new URLSearchParams({ q: query })}`, { signal }),
  createTeam: (data) => request("/teams", { method: "POST", body: JSON.stringify(data) }),
  // Все команды игрока; форму заявки интересуют только команды с его captain_id.
  getMyTeams: (signal) => request("/me/teams", { signal, cache: "no-store" }),
  getMyInvitations: (signal) => request("/me/invitations", { signal, cache: "no-store" }),
  getTeamInvitations: (teamId, signal) =>
    request(`/teams/${encodeURIComponent(teamId)}/invitations`, { signal, cache: "no-store" }),
  invitePlayer: (teamId, data) =>
    request(`/teams/${encodeURIComponent(teamId)}/invitations`, {
      method: "POST",
      body: JSON.stringify(data),
    }),
  answerInvitation: (id, status) =>
    request(`/team-invitations/${encodeURIComponent(id)}`, {
      method: "PATCH",
      body: JSON.stringify({ status }),
    }),
  cancelInvitation: (id) =>
    request(`/team-invitations/${encodeURIComponent(id)}`, { method: "DELETE" }),
  removeTeamMember: (teamId, userId) =>
    request(`/teams/${encodeURIComponent(teamId)}/members/${encodeURIComponent(userId)}`, {
      method: "DELETE",
    }),
  changeTeamMemberRole: (teamId, userId, data) =>
    request(`/teams/${encodeURIComponent(teamId)}/members/${encodeURIComponent(userId)}`, {
      method: "PATCH",
      body: JSON.stringify(data),
    }),
  registerTeam: (tournamentId, teamId) =>
    request(`/tournaments/${encodeURIComponent(tournamentId)}/registrations`, {
      method: "POST",
      body: JSON.stringify({ team_id: teamId }),
    }),
  getRegistrations: (id, signal) =>
    request(`/tournaments/${encodeURIComponent(id)}/registrations`, {
      signal,
      cache: "no-store",
    }),
  decideRegistration: (id, status) =>
    request(`/registrations/${encodeURIComponent(id)}`, {
      method: "PATCH",
      body: JSON.stringify({ status }),
    }),
  closeRegistration: (id) =>
    request(`/tournaments/${encodeURIComponent(id)}/close-registration`, {
      method: "POST",
    }),
};

export function fieldErrors(error) {
  if (!Array.isArray(error.detail)) return {};
  const errors = {};
  for (const item of error.detail) {
    const field = item.loc?.[1];
    if (!field || errors[field]) continue;
    const messages = {
      title: "Введите название от 1 до 128 символов",
      starts_at: "Укажите будущую дату и время начала",
      max_teams: "Выберите 4, 8 или 16 команд",
      game: "Выберите игру из списка",
    };
    errors[field] = messages[field] ?? "Проверьте значение поля";
  }
  return errors;
}

export function formatDate(value) {
  return new Intl.DateTimeFormat("ru-RU", {
    dateStyle: "long",
    timeStyle: "short",
    timeZone: "Europe/Moscow",
  }).format(new Date(value));
}

// Профиль игрока. Ошибка — ApiError: для несуществующего игрока error.status === 404
export function getUserProfile(id) {
  return request(`/users/${encodeURIComponent(id)}`);
}

// statuses — один статус или список: главная берёт все нужные статусы одним запросом
export async function getTournaments(statuses, signal) {
  const list = [].concat(statuses);
  if (process.env.NEXT_PUBLIC_API_MOCKS === "true") {
    const { homeTournaments } = await import("@/data/home-tournaments");
    const items = homeTournaments.filter((tournament) => list.includes(tournament.status));
    return { items, total: items.length };
  }

  const query = new URLSearchParams(list.map((status) => ["status", status]));
  const data = await request(`/tournaments?${query}`, {
    cache: "no-store",
    signal,
  });

  if (!Array.isArray(data.items)) {
    throw new Error("Некорректный список турниров");
  }

  return data;
}
