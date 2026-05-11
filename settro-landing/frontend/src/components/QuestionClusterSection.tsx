import { Link } from 'react-router-dom';
import { ownerQuestionPages, type OwnerQuestionPageKey } from '../content/ownerQuestionPages';
import { ROUTE_SEO } from '../seo/routeSeo';

interface QuestionClusterSectionProps {
  questionKeys: OwnerQuestionPageKey[];
  intro?: string;
  title?: string;
}

const defaultIntro = 'These pages answer explicit owner and operator questions first, then point back to the right workflow or calculator page when you want to go deeper.';

export default function QuestionClusterSection({
  questionKeys,
  intro = defaultIntro,
  title = 'Questions restaurant owners ask'
}: QuestionClusterSectionProps) {
  return (
    <section className="glass-card" style={{ padding: '28px' }}>
      <h2 style={{ fontSize: 'clamp(1.6rem, 2.6vw, 2.2rem)', fontWeight: 800, marginBottom: '12px' }}>
        {title}
      </h2>
      <p className="text-muted" style={{ lineHeight: 1.7, marginBottom: '20px', maxWidth: '860px' }}>
        {intro}
      </p>
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(240px, 1fr))', gap: '16px' }}>
        {questionKeys.map((key) => {
          const content = ownerQuestionPages[key];
          const seo = ROUTE_SEO[key];

          return (
            <Link
              key={key}
              to={seo.routePath}
              style={{
                textDecoration: 'none',
                color: 'inherit',
                border: '1px solid var(--badge-border)',
                borderRadius: '18px',
                padding: '18px',
                background: 'var(--section-bg)'
              }}
            >
              <div
                style={{
                  fontSize: '0.78rem',
                  textTransform: 'uppercase',
                  letterSpacing: '0.08em',
                  fontWeight: 700,
                  color: 'var(--text-reassurance)',
                  marginBottom: '10px'
                }}
              >
                Owner question
              </div>
              <div style={{ fontWeight: 700, lineHeight: 1.4, marginBottom: '10px' }}>{content.question}</div>
              <div className="text-muted" style={{ lineHeight: 1.7 }}>
                {content.shortAnswer}
              </div>
            </Link>
          );
        })}
      </div>
    </section>
  );
}
