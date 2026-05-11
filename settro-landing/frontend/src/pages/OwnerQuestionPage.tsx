import type { CSSProperties } from 'react';
import { Link } from 'react-router-dom';
import AppAttributionLink from '../components/AppAttributionLink';
import Footer from '../components/Footer';
import Navbar from '../components/Navbar';
import QuestionClusterSection from '../components/QuestionClusterSection';
import { ownerQuestionPages, type OwnerQuestionPageKey } from '../content/ownerQuestionPages';
import { QUESTION_CLUSTERS } from '../content/questionClusters';
import SeoHead from '../seo/SeoHead';
import { ROUTE_SEO } from '../seo/routeSeo';

interface OwnerQuestionPageProps {
  pageKey: OwnerQuestionPageKey;
}

const sectionHeadingStyle: CSSProperties = {
  fontSize: 'clamp(1.8rem, 3vw, 2.5rem)',
  fontWeight: 800,
  marginBottom: '16px'
};

const sectionIntroStyle: CSSProperties = {
  color: 'var(--text-muted)',
  maxWidth: '760px',
  marginBottom: '24px',
  lineHeight: 1.7
};

export default function OwnerQuestionPage({ pageKey }: OwnerQuestionPageProps) {
  const content = ownerQuestionPages[pageKey];
  const seo = ROUTE_SEO[pageKey];
  const cluster = QUESTION_CLUSTERS[content.cluster];
  const primaryHub = ROUTE_SEO[content.primaryHubRoute];
  const siblingQuestions = cluster.questionKeys.filter((key) => key !== pageKey);
  const lastUpdated = new Intl.DateTimeFormat('en-US', {
    month: 'long',
    day: 'numeric',
    year: 'numeric',
    timeZone: 'UTC'
  }).format(new Date(`${content.lastReviewedAt}T12:00:00Z`));

  return (
    <div style={{ backgroundColor: 'var(--bg-color)', minHeight: '100vh', color: 'var(--text-color)' }}>
      <SeoHead config={seo} />
      <Navbar />

      <main style={{ paddingTop: '120px', paddingBottom: '80px' }}>
        <div className="container" style={{ display: 'grid', gap: '32px' }}>
          <section className="glass-card" style={{ padding: '40px 32px' }}>
            <div
              style={{
                display: 'inline-flex',
                alignItems: 'center',
                gap: '8px',
                padding: '8px 14px',
                borderRadius: '9999px',
                background: 'var(--badge-bg)',
                border: '1px solid var(--badge-border)',
                marginBottom: '20px'
              }}
            >
              <span
                style={{
                  width: '8px',
                  height: '8px',
                  borderRadius: '50%',
                  background: 'var(--hero-dot)'
                }}
              />
              <span style={{ fontSize: '0.82rem', fontWeight: 700, color: 'var(--text-label)', textTransform: 'uppercase', letterSpacing: '0.05em' }}>
                Owner question
              </span>
            </div>

            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(280px, 1fr))', gap: '28px' }}>
              <div>
                <h1
                  style={{
                    fontSize: 'clamp(2.4rem, 5vw, 4.1rem)',
                    lineHeight: 1.03,
                    fontWeight: 800,
                    letterSpacing: '-0.03em',
                    marginBottom: '18px',
                    maxWidth: '900px'
                  }}
                >
                  {content.question}
                </h1>
                <p className="text-muted owner-question-short-answer" style={{ fontSize: '1.08rem', lineHeight: 1.8, maxWidth: '760px', margin: 0 }}>
                  {content.shortAnswer}
                </p>

                <div
                  className="owner-question-meta"
                  style={{
                    display: 'flex',
                    flexWrap: 'wrap',
                    gap: '12px',
                    marginTop: '18px',
                    color: 'var(--text-muted)',
                    fontSize: '0.94rem'
                  }}
                >
                  <span>Last updated {lastUpdated}</span>
                  <span>By {seo.author.name}</span>
                  <Link to={primaryHub.routePath} style={{ color: 'var(--primary-color)', textDecoration: 'none', fontWeight: 600 }}>
                    Primary hub: {primaryHub.h1}
                  </Link>
                </div>
              </div>

              <aside
                style={{
                  background: 'linear-gradient(135deg, var(--glass-bg), var(--section-bg))',
                  border: '1px solid var(--badge-border)',
                  borderRadius: '24px',
                  padding: '24px'
                }}
              >
                <div style={{ fontSize: '0.78rem', textTransform: 'uppercase', letterSpacing: '0.08em', fontWeight: 700, color: 'var(--text-reassurance)', marginBottom: '12px' }}>
                  Direct answer
                </div>
                <ul style={{ listStyle: 'none', display: 'grid', gap: '12px', margin: 0, padding: 0 }}>
                  {content.directAnswerBullets.map((item) => (
                    <li key={item} style={{ display: 'flex', gap: '12px', color: 'var(--feature-text)', lineHeight: 1.6 }}>
                      <span style={{ color: 'var(--accent-color)', fontWeight: 700 }}>+</span>
                      <span>{item}</span>
                    </li>
                  ))}
                </ul>
              </aside>
            </div>
          </section>

          <section className="glass-card" style={{ padding: '28px' }}>
            <h2 style={{ ...sectionHeadingStyle, fontSize: 'clamp(1.6rem, 2.6vw, 2.2rem)' }}>What this costs operators</h2>
            <p style={{ ...sectionIntroStyle, marginBottom: 0, maxWidth: '880px' }}>{content.ownerPain}</p>
          </section>

          <section className="glass-card" style={{ padding: '28px' }}>
            <h2 style={{ ...sectionHeadingStyle, fontSize: 'clamp(1.6rem, 2.6vw, 2.2rem)' }}>{content.decisionSection.title}</h2>
            <p className="owner-question-decision-intro" style={sectionIntroStyle}>
              {content.decisionSection.intro}
            </p>
            <div style={{ overflowX: 'auto' }}>
              <table style={{ width: '100%', borderCollapse: 'collapse', minWidth: '720px' }}>
                <thead>
                  <tr style={{ background: 'var(--section-bg)' }}>
                    {content.decisionSection.columns.map((column) => (
                      <th
                        key={column}
                        style={{
                          textAlign: 'left',
                          padding: '18px 20px',
                          fontWeight: 700,
                          borderBottom: '1px solid var(--section-border)'
                        }}
                      >
                        {column}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {content.decisionSection.rows.map((row, index) => (
                    <tr key={row.label}>
                      <td style={{ padding: '20px', verticalAlign: 'top', fontWeight: 600, borderBottom: index === content.decisionSection.rows.length - 1 ? 'none' : '1px solid var(--section-border)' }}>
                        {row.label}
                      </td>
                      <td style={{ padding: '20px', verticalAlign: 'top', lineHeight: 1.7, borderBottom: index === content.decisionSection.rows.length - 1 ? 'none' : '1px solid var(--section-border)' }}>
                        {row.recommendation}
                      </td>
                      <td style={{ padding: '20px', verticalAlign: 'top', lineHeight: 1.7, color: 'var(--text-muted)', borderBottom: index === content.decisionSection.rows.length - 1 ? 'none' : '1px solid var(--section-border)' }}>
                        {row.why}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </section>

          <section style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(280px, 1fr))', gap: '24px' }}>
            <div className="glass-card" style={{ padding: '28px' }}>
              <h2 style={{ ...sectionHeadingStyle, fontSize: 'clamp(1.6rem, 2.6vw, 2.2rem)' }}>Operator checklist</h2>
              <ul style={{ listStyle: 'none', display: 'grid', gap: '14px', margin: 0, padding: 0 }}>
                {content.operatorChecklist.map((item) => (
                  <li key={item} style={{ display: 'flex', gap: '12px', lineHeight: 1.6, color: 'var(--feature-text)' }}>
                    <span style={{ color: 'var(--accent-color)', fontWeight: 700 }}>+</span>
                    <span>{item}</span>
                  </li>
                ))}
              </ul>
            </div>

            <div className="glass-card" style={{ padding: '28px' }}>
              <h2 style={{ ...sectionHeadingStyle, fontSize: 'clamp(1.6rem, 2.6vw, 2.2rem)' }}>Related resources</h2>
              <div style={{ display: 'grid', gap: '14px' }}>
                {content.relatedResources.map((resource) => (
                  <Link
                    key={resource.path}
                    to={resource.path}
                    style={{
                      textDecoration: 'none',
                      color: 'inherit',
                      border: '1px solid var(--badge-border)',
                      borderRadius: '18px',
                      padding: '16px',
                      background: 'var(--section-bg)'
                    }}
                  >
                    <div style={{ fontWeight: 700, marginBottom: '8px' }}>{resource.label}</div>
                    <div className="text-muted">Open resource</div>
                  </Link>
                ))}
              </div>
            </div>
          </section>

          {siblingQuestions.length > 0 && (
            <QuestionClusterSection
              questionKeys={siblingQuestions}
              intro={`More owner questions in ${cluster.label.toLowerCase()}. Use the question pages when you want the answer first, then jump back to the main workflow page when you are ready to evaluate options.`}
            />
          )}

          <section>
            <h2 style={sectionHeadingStyle}>Common questions</h2>
            <div style={{ display: 'grid', gap: '16px' }}>
              {content.faq.map((faq) => (
                <article key={faq.question} className="glass-card" style={{ padding: '24px' }}>
                  <h3 style={{ fontSize: '1.1rem', fontWeight: 700, marginBottom: '10px' }}>{faq.question}</h3>
                  <p className="text-muted" style={{ lineHeight: 1.7, margin: 0 }}>{faq.answer}</p>
                </article>
              ))}
            </div>
          </section>

          <section>
            <h2 style={sectionHeadingStyle}>Sources and claims used here</h2>
            <p style={sectionIntroStyle}>
              Industry context, Settro public claims, and public app proof are labeled separately so operators can see what is broader restaurant context, what Settro states on its public site, and what is surfaced here from the product workflow itself.
            </p>
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(240px, 1fr))', gap: '16px' }}>
              {content.sources.map((source) => (
                <a
                  key={source.href}
                  href={source.href}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="glass-card"
                  style={{ padding: '24px', textDecoration: 'none', color: 'inherit' }}
                >
                  <div
                    style={{
                      display: 'inline-flex',
                      alignItems: 'center',
                      gap: '8px',
                      padding: '8px 12px',
                      borderRadius: '9999px',
                      background: 'var(--badge-bg)',
                      border: '1px solid var(--badge-border)',
                      marginBottom: '14px',
                      fontSize: '0.75rem',
                      fontWeight: 700,
                      letterSpacing: '0.06em',
                      textTransform: 'uppercase',
                      color: 'var(--text-label)'
                    }}
                  >
                    {source.category}
                  </div>
                  <div style={{ fontWeight: 700, marginBottom: '8px', lineHeight: 1.4 }}>{source.label}</div>
                  <div className="text-muted" style={{ lineHeight: 1.7 }}>{source.note}</div>
                </a>
              ))}
            </div>
          </section>

          <section className="glass-card" style={{ padding: '32px' }}>
            <h2 style={{ ...sectionHeadingStyle, fontSize: 'clamp(1.6rem, 2.6vw, 2.2rem)' }}>{content.recommendedNextStep.title}</h2>
            <p style={{ ...sectionIntroStyle, marginBottom: '20px', maxWidth: '840px' }}>{content.recommendedNextStep.description}</p>
            <div style={{ display: 'flex', flexWrap: 'wrap', gap: '16px' }}>
              <Link className="btn btn-primary" to={content.recommendedNextStep.path}>
                {content.recommendedNextStep.label}
              </Link>
              <AppAttributionLink
                className="btn btn-outline"
                style={{ background: 'none' }}
                targetHref="https://app.settro.net/demo-request"
              >
                Talk to Settro
              </AppAttributionLink>
            </div>
          </section>
        </div>
      </main>

      <Footer />
    </div>
  );
}
