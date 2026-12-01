// Буквы вместо логотипа: «Night Wolves» → NW, «Frostbyte» → FR, ник «Shadow» → S
export function initials(name, letters = 2) {
  const words = String(name ?? "")
    .trim()
    .split(/\s+/)
    .filter(Boolean);
  if (!words.length) return "?";
  const chars =
    words.length > 1 || letters === 1
      ? words.slice(0, letters).map((word) => Array.from(word)[0])
      : Array.from(words[0]).slice(0, letters);
  return chars.join("").toUpperCase();
}

// size: "sm" 34px, "md" 40px, "lg" 88px, "xl" 112px. accent — своя команда или победитель.
// dashed — игрок без аккаунта на сайте.
export default function TeamAvatar({ name, size = "md", accent = false, dashed = false, letters }) {
  const classes = ["avatar", `avatar-${size}`];
  if (accent) classes.push("avatar-accent");
  if (dashed) classes.push("avatar-dashed");
  return (
    <span className={classes.join(" ")} aria-hidden="true">
      {initials(name, letters ?? (size === "sm" ? 1 : 2))}
    </span>
  );
}
