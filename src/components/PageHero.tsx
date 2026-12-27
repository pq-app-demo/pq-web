import type { ReactNode } from 'react';

interface PageHeroProps {
  titleId: string;
  title: string;
  text: string;
  /** A key state above the title. */
  label?: string;
  /** The action, and a note below it if there is one. */
  children: ReactNode;
}

/** What a page shows before it has an account to work with: text on the left, the dot symbol on the right. */
export function PageHero({ titleId, title, text, label, children }: PageHeroProps) {
  return (
    <section className="upgrade-hero" aria-labelledby={titleId}>
      <div className="hero-copy">
        {label && <span className="b-state">{label}</span>}
        <h1 id={titleId} className="b-h1">
          {title}
        </h1>
        <p className="b-lead">{text}</p>
        {children}
      </div>
      <div className="hero-art">
        <img
          src="/dots-symbol-transparent.svg"
          alt=""
          width={440}
          height={440}
          className="hero-dots"
        />
      </div>
    </section>
  );
}
