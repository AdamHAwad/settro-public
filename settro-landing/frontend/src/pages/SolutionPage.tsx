import type { CSSProperties } from 'react';
import { Link } from 'react-router-dom';
import AppAttributionLink from '../components/AppAttributionLink';
import Navbar from '../components/Navbar';
import Footer from '../components/Footer';
import QuestionClusterSection from '../components/QuestionClusterSection';
import type { OwnerQuestionPageKey } from '../content/ownerQuestionPages';
import type { SolutionPageKey } from '../content/pageKeys';
import SeoHead from '../seo/SeoHead';
import { ROUTE_SEO } from '../seo/routeSeo';
import solutionPagesRaw from '../content/solutionPages.json';

interface SolutionPageProps {
  pageKey: SolutionPageKey;
}

interface SolutionPageContent {
  eyebrow: string;
  title: string;
  lead: string;
  quickTakeItems: string[];
  fitItems: string[];
  steps: Array<{
    title: string;
    body: string;
  }>;
  checklistItems: string[];
  comparisonRows: Array<{
    criterion: string;
    generic: string;
    settro: string;
  }>;
  faqs: Array<{
    question: string;
    answer: string;
  }>;
  bridgeSection?: {
    title: string;
    intro: string;
    items: string[];
  };
  relatedQuestions?: OwnerQuestionPageKey[];
  secondaryCta?: {
    label: string;
    path: string;
  };
  proofSection?: {
    title: string;
    intro: string;
    cards: Array<{
      eyebrow: string;
      title: string;
      body: string;
    }>;
    screenshots?: Array<{
      src: string;
      alt: string;
      caption: string;
    }>;
  };
  videoDemo?: {
    title: string;
    description: string;
    src: string;
    poster: string;
  };
  relatedResources: Array<{
    label: string;
    path: string;
  }>;
  sources: Array<{
    label: string;
    href: string;
    note: string;
  }>;
}

const solutionPages = solutionPagesRaw as Record<SolutionPageKey, SolutionPageContent>;

const sectionHeadingStyle: CSSProperties = {
  fontSize: 'clamp(1.8rem, 3vw, 2.5rem)',
  fontWeight: 800,
  marginBottom: '16px'
};

const sectionIntroStyle: CSSProperties = {
  color: 'var(--text-muted)',
  maxWidth: '760px',
  marginBottom: '32px',
  lineHeight: 1.7
};

export default function SolutionPage({ pageKey }: SolutionPageProps) {
  const content = solutionPages[pageKey];
  const seo = ROUTE_SEO[pageKey];

  return (
    <div style={{ backgroundColor: 'var(--bg-color)', minHeight: '100vh', color: 'var(--text-color)' }}>
      <SeoHead config={seo} />
      <Navbar />

      <main style={{ paddingTop: '120px', paddingBottom: '80px' }}>
        <div className="container" style={{ display: 'grid', gap: '56px' }}>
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
                {content.eyebrow}
              </span>
            </div>

            <div style={{ display: 'grid', gridTemplateColumns: 'minmax(0, 1.6fr) minmax(280px, 0.9fr)', gap: '28px' }}>
              <div>
                <h1
                  style={{
                    fontSize: 'clamp(2.4rem, 5vw, 4.2rem)',
                    lineHeight: 1.03,
                    fontWeight: 800,
                    letterSpacing: '-0.03em',
                    marginBottom: '20px',
                    maxWidth: '900px'
                  }}
                >
                  {content.title}
                </h1>
                <p className="text-muted solution-proof" style={{ fontSize: '1.12rem', lineHeight: 1.75, maxWidth: '760px' }}>
                  {content.lead}
                </p>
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
                  Quick answer
                </div>
                <ul style={{ listStyle: 'none', display: 'grid', gap: '12px' }}>
                  {content.quickTakeItems.map((item) => (
                    <li key={item} style={{ display: 'flex', gap: '12px', color: 'var(--feature-text)', lineHeight: 1.6 }}>
                      <span style={{ color: 'var(--accent-color)', fontWeight: 700 }}>+</span>
                      <span>{item}</span>
                    </li>
                  ))}
                </ul>
              </aside>
            </div>

            <div style={{ display: 'flex', flexWrap: 'wrap', gap: '16px', marginTop: '28px' }}>
              <AppAttributionLink className="btn btn-primary" targetHref="https://app.settro.net/register">
                Get Started
              </AppAttributionLink>
              {content.secondaryCta && (
                <Link className="btn btn-outline" to={content.secondaryCta.path}>
                  {content.secondaryCta.label}
                </Link>
              )}
              <AppAttributionLink
                className="btn btn-outline"
                style={{ background: 'none' }}
                targetHref="https://app.settro.net/demo-request"
              >
                Talk to Settro
              </AppAttributionLink>
            </div>
          </section>

          {content.proofSection && (
            <section className="glass-card" style={{ padding: '28px' }}>
              <h2 style={{ ...sectionHeadingStyle, fontSize: 'clamp(1.6rem, 2.6vw, 2.2rem)' }}>{content.proofSection.title}</h2>
              <p style={sectionIntroStyle}>{content.proofSection.intro}</p>

              {content.proofSection.screenshots && content.proofSection.screenshots.length > 0 && (
                <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(280px, 1fr))', gap: '20px', marginBottom: '24px' }}>
                  {content.proofSection.screenshots.map((screenshot) => (
                    <figure
                      key={screenshot.src}
                      style={{
                        margin: 0,
                        border: '1px solid var(--badge-border)',
                        borderRadius: '20px',
                        overflow: 'hidden',
                        background: 'var(--section-bg)'
                      }}
                    >
                      <img src={screenshot.src} alt={screenshot.alt} style={{ width: '100%', display: 'block' }} />
                      <figcaption className="text-muted" style={{ padding: '16px', lineHeight: 1.6 }}>
                        {screenshot.caption}
                      </figcaption>
                    </figure>
                  ))}
                </div>
              )}

              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(240px, 1fr))', gap: '16px' }}>
                {content.proofSection.cards.map((card) => (
                  <article key={card.title} className="glass-card" style={{ padding: '24px', background: 'var(--section-bg)' }}>
                    <div style={{ fontSize: '0.78rem', fontWeight: 700, textTransform: 'uppercase', letterSpacing: '0.08em', color: 'var(--text-reassurance)', marginBottom: '10px' }}>
                      {card.eyebrow}
                    </div>
                    <h3 style={{ fontSize: '1.1rem', fontWeight: 700, marginBottom: '10px' }}>{card.title}</h3>
                    <p className="text-muted" style={{ lineHeight: 1.7, margin: 0 }}>{card.body}</p>
                  </article>
                ))}
              </div>
            </section>
          )}

          <section>
            <h2 style={sectionHeadingStyle}>Best fit for</h2>
            <p style={sectionIntroStyle}>
              These pages are written around concrete operator workflows, not generic software category language. This route is a strong fit when the team wants to protect direct-order revenue and keep demand usable from the first customer touchpoint.
            </p>
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(240px, 1fr))', gap: '20px' }}>
              {content.fitItems.map((item) => (
                <article key={item} className="glass-card" style={{ padding: '24px' }}>
                  <div style={{ fontSize: '0.82rem', fontWeight: 700, textTransform: 'uppercase', letterSpacing: '0.05em', color: 'var(--secondary-color)', marginBottom: '10px' }}>
                    Use case
                  </div>
                  <p style={{ color: 'var(--feature-text)', lineHeight: 1.7 }}>{item}</p>
                </article>
              ))}
            </div>
          </section>

          <section>
            <h2 style={sectionHeadingStyle}>How the workflow should work</h2>
            <p style={sectionIntroStyle}>
              Search demand in this cluster is really a workflow question. Buyers want to know how the order moves from guest intent to restaurant action without getting lost in callbacks, channel switching, or manual cleanup.
            </p>
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(240px, 1fr))', gap: '20px' }}>
              {content.steps.map((step, index) => (
                <article key={step.title} className="glass-card" style={{ padding: '24px' }}>
                  <div style={{ fontSize: '0.78rem', fontWeight: 700, textTransform: 'uppercase', letterSpacing: '0.08em', color: 'var(--text-reassurance)', marginBottom: '14px' }}>
                    Step {index + 1}
                  </div>
                  <h3 style={{ fontSize: '1.2rem', fontWeight: 700, marginBottom: '10px' }}>{step.title}</h3>
                  <p style={{ color: 'var(--feature-text)', lineHeight: 1.7 }}>{step.body}</p>
                </article>
              ))}
            </div>
          </section>

          <section style={{ display: 'grid', gridTemplateColumns: 'minmax(0, 1.25fr) minmax(280px, 0.9fr)', gap: '24px' }}>
            <div className="glass-card" style={{ padding: '28px' }}>
              <h2 style={{ ...sectionHeadingStyle, fontSize: 'clamp(1.6rem, 2.6vw, 2.2rem)' }}>What to verify before you buy</h2>
              <ul style={{ listStyle: 'none', display: 'grid', gap: '14px' }}>
                {content.checklistItems.map((item) => (
                  <li key={item} style={{ display: 'flex', gap: '12px', lineHeight: 1.6, color: 'var(--feature-text)' }}>
                    <span style={{ color: 'var(--accent-color)', fontWeight: 700 }}>+</span>
                    <span>{item}</span>
                  </li>
                ))}
              </ul>
            </div>

            <div className="glass-card" style={{ padding: '28px' }}>
              <div style={{ fontSize: '0.78rem', textTransform: 'uppercase', letterSpacing: '0.08em', fontWeight: 700, color: 'var(--text-reassurance)', marginBottom: '12px' }}>
                Evidence-backed
              </div>
              <p className="text-muted" style={{ lineHeight: 1.7, marginBottom: '16px' }}>
                Settro's public site already grounds this topic in restaurant ordering, direct-order recovery, social messaging, and AI-assisted workflow context. The links below are the public references currently used or linked by the site.
              </p>
              <div style={{ display: 'grid', gap: '14px' }}>
                {content.sources.map((source) => (
                  <a
                    key={source.href}
                    href={source.href}
                    target="_blank"
                    rel="noopener noreferrer"
                    style={{
                      textDecoration: 'none',
                      color: 'inherit',
                      border: '1px solid var(--badge-border)',
                      borderRadius: '18px',
                      padding: '16px',
                      background: 'var(--section-bg)'
                    }}
                  >
                    <div style={{ fontWeight: 700, marginBottom: '6px' }}>{source.label}</div>
                    <div className="text-muted" style={{ lineHeight: 1.6 }}>{source.note}</div>
                  </a>
                ))}
              </div>
            </div>
          </section>

          {content.bridgeSection && (
            <section className="glass-card" style={{ padding: '28px' }}>
              <h2 style={{ ...sectionHeadingStyle, fontSize: 'clamp(1.6rem, 2.6vw, 2.2rem)' }}>{content.bridgeSection.title}</h2>
              <p style={{ ...sectionIntroStyle, marginBottom: '20px', maxWidth: '880px' }}>{content.bridgeSection.intro}</p>
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))', gap: '16px' }}>
                {content.bridgeSection.items.map((item, index) => (
                  <article key={item} style={{ border: '1px solid var(--badge-border)', borderRadius: '18px', padding: '20px', background: 'var(--section-bg)' }}>
                    <div style={{ fontSize: '0.78rem', fontWeight: 700, textTransform: 'uppercase', letterSpacing: '0.08em', color: 'var(--text-reassurance)', marginBottom: '10px' }}>
                      Flow {index + 1}
                    </div>
                    <p style={{ margin: 0, lineHeight: 1.7, color: 'var(--feature-text)' }}>{item}</p>
                  </article>
                ))}
              </div>
            </section>
          )}

          {content.videoDemo && (
            <section className="glass-card" style={{ padding: '28px' }}>
              <h2 style={{ ...sectionHeadingStyle, fontSize: 'clamp(1.6rem, 2.6vw, 2.2rem)' }}>{content.videoDemo.title}</h2>
              <p style={{ ...sectionIntroStyle, marginBottom: '20px', maxWidth: '880px' }}>{content.videoDemo.description}</p>
              <div style={{ borderRadius: '20px', overflow: 'hidden', border: '1px solid var(--badge-border)', background: 'var(--section-bg)' }}>
                <video
                  controls
                  playsInline
                  preload="metadata"
                  poster={content.videoDemo.poster}
                  style={{ width: '100%', display: 'block', maxHeight: '720px', background: '#000' }}
                >
                  <source src={content.videoDemo.src} type="video/mp4" />
                  Your browser does not support the video tag.
                </video>
              </div>
            </section>
          )}

          <section>
            <h2 style={sectionHeadingStyle}>Generic option vs Settro</h2>
            <div className="glass-card" style={{ overflow: 'hidden' }}>
              <div style={{ display: 'grid', gridTemplateColumns: '1.1fr 1fr 1fr', borderBottom: '1px solid var(--section-border)' }}>
                <div style={{ padding: '18px 20px', fontWeight: 700 }}>What matters</div>
                <div style={{ padding: '18px 20px', fontWeight: 700, color: 'var(--text-muted)' }}>Generic option</div>
                <div style={{ padding: '18px 20px', fontWeight: 700, color: 'var(--primary-color)' }}>Settro</div>
              </div>
              {content.comparisonRows.map((row, index) => (
                <div
                  key={row.criterion}
                  style={{
                    display: 'grid',
                    gridTemplateColumns: '1.1fr 1fr 1fr',
                    borderBottom: index === content.comparisonRows.length - 1 ? 'none' : '1px solid var(--section-border)'
                  }}
                >
                  <div style={{ padding: '20px', fontWeight: 600 }}>{row.criterion}</div>
                  <div style={{ padding: '20px', color: 'var(--text-muted)', lineHeight: 1.7 }}>{row.generic}</div>
                  <div style={{ padding: '20px', lineHeight: 1.7 }}>{row.settro}</div>
                </div>
              ))}
            </div>
          </section>

          <section>
            <h2 style={sectionHeadingStyle}>Common questions</h2>
            <div style={{ display: 'grid', gap: '16px' }}>
              {content.faqs.map((faq) => (
                <article key={faq.question} className="glass-card" style={{ padding: '24px' }}>
                  <h3 style={{ fontSize: '1.1rem', fontWeight: 700, marginBottom: '10px' }}>{faq.question}</h3>
                  <p className="text-muted" style={{ lineHeight: 1.7 }}>{faq.answer}</p>
                </article>
              ))}
            </div>
          </section>

          {content.relatedQuestions && content.relatedQuestions.length > 0 && (
            <QuestionClusterSection
              questionKeys={content.relatedQuestions}
              intro="These routes answer explicit owner questions in plain operator language first. Use them when the search intent is a problem statement, then come back here when you want to evaluate the workflow itself."
            />
          )}

          <section className="glass-card" style={{ padding: '28px' }}>
            <h2 style={{ ...sectionHeadingStyle, fontSize: 'clamp(1.6rem, 2.6vw, 2.2rem)' }}>Related resources</h2>
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(240px, 1fr))', gap: '16px' }}>
              {content.relatedResources.map((resource) => (
                <Link
                  key={resource.path}
                  to={resource.path}
                  style={{
                    textDecoration: 'none',
                    color: 'inherit',
                    border: '1px solid var(--badge-border)',
                    borderRadius: '18px',
                    padding: '18px',
                    background: 'var(--section-bg)'
                  }}
                >
                  <div style={{ fontWeight: 700, marginBottom: '8px' }}>{resource.label}</div>
                  <div className="text-muted">Open resource</div>
                </Link>
              ))}
            </div>
          </section>
        </div>
      </main>

      <Footer />
    </div>
  );
}
