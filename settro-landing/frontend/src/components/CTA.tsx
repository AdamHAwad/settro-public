import AppAttributionLink from './AppAttributionLink';
import { useTheme } from '../contexts/ThemeContext';
import logoWhite from '../assets/final-logo-white.svg';
import logoBlack from '../assets/final-logo-black.svg';

export default function CTA() {
    const { theme } = useTheme();
    const logo = theme === 'dark' ? logoWhite : logoBlack;

    return (
        <section style={{ padding: '120px 0', position: 'relative', overflow: 'hidden' }}>
            {/* Background Glow */}
            <div style={{
                position: 'absolute',
                top: '50%',
                left: '50%',
                transform: 'translate(-50%, -50%)',
                width: '100%',
                height: '100%',
                background: 'radial-gradient(circle, var(--hero-glow) 0%, transparent 70%)',
                zIndex: -1
            }}></div>

            <div className="container" style={{ textAlign: 'center', maxWidth: '800px' }}>
                <div className="animate-slide-up" style={{
                    display: 'inline-block',
                    padding: '8px 16px',
                    background: 'var(--success-bg)',
                    border: '1px solid rgba(16, 185, 129, 0.2)',
                    borderRadius: '100px',
                    color: 'var(--accent-color)',
                    fontSize: '0.875rem',
                    fontWeight: 600,
                    marginBottom: '24px'
                }}>
                    Capture direct-order demand with Settro
                </div>

                <div className="animate-slide-up delay-100" style={{ marginBottom: '24px' }}>
                    <img src={logo} alt="Settro Logo" style={{ height: '80px', width: 'auto' }} />
                </div>

                <h2 className="animate-slide-up delay-100" style={{
                    fontSize: 'clamp(2.5rem, 5vw, 4rem)',
                    fontWeight: 800,
                    marginBottom: '24px',
                    lineHeight: 1.1
                }}>
                    Capture phone demand and social demand.<br />
                    <span style={{
                        background: 'linear-gradient(135deg, var(--primary-gradient-start), var(--primary-gradient-end))',
                        WebkitBackgroundClip: 'text',
                        WebkitTextFillColor: 'transparent'
                    }}>Start Today.</span>
                </h2>

                <p className="animate-slide-up delay-200" style={{
                    fontSize: '1.25rem',
                    color: 'var(--text-muted)',
                    marginBottom: '40px',
                    lineHeight: 1.6
                }}>
                    Recover missed calls, handle SMS and DM orders, and give promo reels a direct path into customer conversations. Simple setup with month-to-month billing.
                </p>

                <div className="animate-slide-up delay-300">
                    <AppAttributionLink className="btn btn-primary" style={{ padding: '20px 60px', fontSize: '1.25rem', textDecoration: 'none', display: 'inline-block' }} targetHref="https://app.settro.net/register">
                        Get Started
                    </AppAttributionLink>
                </div>

                <div className="animate-slide-up delay-300 cta-guarantee-wrap">
                    <div className="guarantee-chip cta-guarantee">
                        <span className="guarantee-chip-icon" aria-hidden="true">✓</span>
                        <span>Talk to us about onboarding performance expectations for your location</span>
                    </div>
                </div>
            </div>
        </section>
    );
}
