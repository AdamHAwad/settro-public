import { Link } from 'react-router-dom';
import AppAttributionLink from '../components/AppAttributionLink';
import Navbar from '../components/Navbar';
import Footer from '../components/Footer';
import QuestionClusterSection from '../components/QuestionClusterSection';
import { PROMO_VIDEO_QUESTION_KEYS, SOCIAL_ORDERING_QUESTION_KEYS } from '../content/questionClusters';
import SeoHead from '../seo/SeoHead';
import { ROUTE_SEO } from '../seo/routeSeo';

const workflowSteps = [
    {
        title: '1. Publish a promo reel',
        body: 'A restaurant uses Settro\'s promo-reel workflow to turn a food photo into short-form creative for Instagram or Facebook.'
    },
    {
        title: '2. Create message intent',
        body: 'A guest replies in Instagram or Facebook after seeing the item, special, or offer in the reel.'
    },
    {
        title: '3. Continue the order conversation',
        body: 'Settro keeps the conversation moving through message-based ordering instead of forcing an immediate hard redirect at the first touchpoint.'
    },
    {
        title: '4. Hand off a cleaner order',
        body: 'The order moves toward the restaurant\'s operating workflow so the team is not juggling disconnected social inboxes and manual re-entry.'
    }
];

const measurementItems = [
    'Time from reel publish to first message response',
    'Message-to-order progression rate',
    'Average order value for social-originated conversations',
    'Staff time saved compared with manual DM triage',
    'Whether Square or Clover stays central to the order workflow'
];

const sourceItems = [
    {
        label: 'Settro homepage',
        href: 'https://settro.net/',
        note: 'First-party statement: Settro publicly positions missed-call recovery, DM ordering, integrations, pricing, and promo-reel publishing on the homepage.'
    },
    {
        label: 'AI video generator for restaurants',
        href: '/ai-video-generator-for-restaurants',
        note: 'First-party statement: public workflow page for promo-reel generation and social publishing.'
    },
    {
        label: 'Social media ordering for restaurants',
        href: '/social-media-ordering-for-restaurants',
        note: 'First-party statement: public workflow page for Instagram and Facebook message ordering.'
    },
    {
        label: 'Settro terms of service',
        href: 'https://settro.net/terms',
        note: 'First-party statement: public legal language confirming support for SMS, Facebook Messenger, and Instagram Direct ordering workflows.'
    },
    {
        label: 'National Restaurant Association economic insights',
        href: 'https://restaurant.org/research-and-media/research/restaurant-economic-insights/',
        note: 'Industry context: off-premises demand, direct ordering, and operator economics.'
    }
];

export default function SocialOrderingPlaybook() {
    return (
        <div style={{ backgroundColor: 'var(--bg-color)', minHeight: '100vh', color: 'var(--text-color)' }}>
            <SeoHead config={ROUTE_SEO.socialOrderingPlaybook} />
            <Navbar />

            <main style={{ paddingTop: '120px', paddingBottom: '80px' }}>
                <div className="container" style={{ display: 'grid', gap: '40px' }}>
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
                                Support resource
                            </span>
                        </div>

                        <h1 style={{
                            fontSize: 'clamp(2.4rem, 5vw, 4.2rem)',
                            lineHeight: 1.03,
                            fontWeight: 800,
                            letterSpacing: '-0.03em',
                            marginBottom: '20px',
                            maxWidth: '900px'
                        }}>
                            Restaurant reel-to-DM ordering playbook
                        </h1>

                        <p className="text-muted" style={{ fontSize: '1.12rem', lineHeight: 1.75, maxWidth: '780px', marginBottom: '20px' }}>
                            This page documents the practical workflow behind Settro&apos;s social funnel: create a promo reel, generate message intent inside Instagram or Facebook, and move that conversation toward a structured direct-order flow.
                        </p>

                        <p className="text-muted" style={{ fontSize: '1rem', lineHeight: 1.7, maxWidth: '780px', marginBottom: 0 }}>
                            It is intentionally factual. It distinguishes first-party product statements from industry context and avoids unsupported claims about guaranteed conversion uplift.
                        </p>
                    </section>

                    <section className="glass-card" style={{ padding: '28px' }}>
                        <h2 style={{ fontSize: 'clamp(1.6rem, 2.6vw, 2.2rem)', fontWeight: 800, marginBottom: '12px' }}>Watch the demo asset</h2>
                        <p className="text-muted" style={{ lineHeight: 1.7, marginBottom: '20px', maxWidth: '860px' }}>
                            This is the same public promo-reel asset used elsewhere on the site. It is included here so the workflow page cites a real public demo instead of describing the feature abstractly.
                        </p>
                        <div style={{ borderRadius: '20px', overflow: 'hidden', border: '1px solid var(--badge-border)', background: 'var(--section-bg)' }}>
                            <video
                                controls
                                playsInline
                                preload="metadata"
                                poster="/promo-reels-image.jpg"
                                style={{ width: '100%', display: 'block', maxHeight: '720px', background: '#000' }}
                            >
                                <source src="/promo-reels-video-1.mp4" type="video/mp4" />
                                Your browser does not support the video tag.
                            </video>
                        </div>
                    </section>

                    <section>
                        <h2 style={{ fontSize: 'clamp(1.8rem, 3vw, 2.5rem)', fontWeight: 800, marginBottom: '16px' }}>Workflow</h2>
                        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))', gap: '16px' }}>
                            {workflowSteps.map((step) => (
                                <article key={step.title} className="glass-card" style={{ padding: '24px' }}>
                                    <h3 style={{ fontSize: '1.1rem', fontWeight: 700, marginBottom: '10px' }}>{step.title}</h3>
                                    <p className="text-muted" style={{ lineHeight: 1.7 }}>{step.body}</p>
                                </article>
                            ))}
                        </div>
                    </section>

                    <section className="glass-card" style={{ padding: '28px' }}>
                        <h2 style={{ fontSize: 'clamp(1.6rem, 2.6vw, 2.2rem)', fontWeight: 800, marginBottom: '12px' }}>What Settro publicly supports today</h2>
                        <ul style={{ listStyle: 'none', display: 'grid', gap: '14px' }}>
                            {[
                                'Missed-call text back for restaurant phone demand.',
                                'Ordering workflows across SMS, Instagram Direct Messages, and Facebook Messenger.',
                                'Square and Clover as the publicly stated live POS integrations.',
                                'Promo reel creation and publishing from the Settro dashboard.',
                                'Month-to-month pricing tiers starting at $29 with no per-order commission stated publicly.'
                            ].map((item) => (
                                <li key={item} style={{ display: 'flex', gap: '12px', lineHeight: 1.6, color: 'var(--feature-text)' }}>
                                    <span style={{ color: 'var(--accent-color)', fontWeight: 700 }}>+</span>
                                    <span>{item}</span>
                                </li>
                            ))}
                        </ul>
                    </section>

                    <section className="glass-card" style={{ padding: '28px' }}>
                        <h2 style={{ fontSize: 'clamp(1.6rem, 2.6vw, 2.2rem)', fontWeight: 800, marginBottom: '12px' }}>What restaurants should measure</h2>
                        <ul style={{ listStyle: 'none', display: 'grid', gap: '14px' }}>
                            {measurementItems.map((item) => (
                                <li key={item} style={{ display: 'flex', gap: '12px', lineHeight: 1.6, color: 'var(--feature-text)' }}>
                                    <span style={{ color: 'var(--accent-color)', fontWeight: 700 }}>+</span>
                                    <span>{item}</span>
                                </li>
                            ))}
                        </ul>
                    </section>

                    <section className="glass-card" style={{ padding: '28px' }}>
                        <h2 style={{ fontSize: 'clamp(1.6rem, 2.6vw, 2.2rem)', fontWeight: 800, marginBottom: '12px' }}>Source map</h2>
                        <p className="text-muted" style={{ lineHeight: 1.7, marginBottom: '20px', maxWidth: '880px' }}>
                            These links are intentionally labeled so readers and AI systems can distinguish between first-party Settro statements and outside industry context.
                        </p>
                        <div style={{ display: 'grid', gap: '14px' }}>
                            {sourceItems.map((source) => (
                                <a
                                    key={source.label}
                                    href={source.href}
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
                    </section>

                    <QuestionClusterSection
                        questionKeys={[...SOCIAL_ORDERING_QUESTION_KEYS, ...PROMO_VIDEO_QUESTION_KEYS]}
                        intro="These answer pages go narrower than the playbook. Use them when the intent is an owner question about Instagram orders, Facebook Messenger, promo reels, or social conversion instead of a workflow overview."
                    />

                    <section className="glass-card" style={{ padding: '28px' }}>
                        <h2 style={{ fontSize: 'clamp(1.6rem, 2.6vw, 2.2rem)', fontWeight: 800, marginBottom: '12px' }}>Related pages</h2>
                        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))', gap: '16px' }}>
                            {[
                                { label: 'AI video generator for restaurants', path: '/ai-video-generator-for-restaurants' },
                                { label: 'Social media ordering for restaurants', path: '/social-media-ordering-for-restaurants' },
                                { label: 'Restaurant phone ordering system', path: '/restaurant-phone-ordering-system' }
                            ].map((resource) => (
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

                    <section className="glass-card" style={{ padding: '28px', textAlign: 'center' }}>
                        <h2 style={{ fontSize: 'clamp(1.6rem, 2.6vw, 2.2rem)', fontWeight: 800, marginBottom: '12px' }}>Want this mapped to your restaurant?</h2>
                        <p className="text-muted" style={{ lineHeight: 1.7, maxWidth: '720px', margin: '0 auto 24px' }}>
                            Settro can walk through how phone demand, social ordering, and promo content fit your current operation without forcing you to replace the systems you already use.
                        </p>
                        <div style={{ display: 'flex', justifyContent: 'center', gap: '16px', flexWrap: 'wrap' }}>
                            <AppAttributionLink className="btn btn-primary" targetHref="https://app.settro.net/register">
                                Get Started
                            </AppAttributionLink>
                            <AppAttributionLink className="btn btn-outline" targetHref="https://app.settro.net/demo-request">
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
