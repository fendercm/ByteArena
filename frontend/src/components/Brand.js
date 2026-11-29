import Link from "next/link";

// Знак логотипа: сетка 2×4 «пикселя», два из них акцентные. Название — моноширинным шрифтом.
const pixels = [false, false, true, false, false, true, false, false];

export function BrandMark() {
  return (
    <span className="brand-mark" aria-hidden="true">
      <span className="brand-pixels">
        {pixels.map((accent, index) => (
          <span key={index} className={accent ? "brand-pixel brand-pixel-accent" : "brand-pixel"} />
        ))}
      </span>
    </span>
  );
}

export default function Brand() {
  return (
    <Link href="/" className="brand" aria-label="ByteArena — на главную">
      <BrandMark />
      bytearena
    </Link>
  );
}
