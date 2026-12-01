import { SeatsBar } from "@/components/TournamentCard";

// Карточка справа от формы: как турнир выглядит для игроков и что будет дальше
export default function FormAside({ heading, date, badge, title, meta, tournament, steps }) {
  return (
    <aside className="form-aside">
      <section className="form-preview" aria-label={heading}>
        <span className="eyebrow">{heading}</span>
        <div className="form-preview-top">
          {date && <span className="form-preview-date">{date}</span>}
          {badge}
        </div>
        <h2 className="form-preview-title">{title}</h2>
        {meta && <p className="muted">{meta}</p>}
        {tournament && <SeatsBar tournament={tournament} />}
      </section>
      <section className="form-steps" aria-label="Что дальше">
        <ol>
          {steps.map((step, index) => (
            <li key={step}>
              <span aria-hidden="true">{String(index + 1).padStart(2, "0")}</span>
              {step}
            </li>
          ))}
        </ol>
      </section>
    </aside>
  );
}
