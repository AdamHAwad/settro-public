
export default function Pricing() {
    const tiers = [
        {
            name: 'Settro Minimal',
            price: 29,
            description: 'Start recovering revenue from Instagram and Facebook',
            features: [
                'AI takes full orders via Instagram DMs',
                'AI takes full orders via Facebook Messenger',
                'Customers order in plain English—no menus to click',
                'See every conversation in your dashboard',
            ],
            highlighted: false,
            color: 'var(--secondary-color)',
        },
        {
            name: 'Settro Growth',
            price: 59,
            description: 'Never lose a phone order again—calls and texts covered',
            features: [
                'Everything in Minimal',
                'Your restaurant\'s own dedicated phone number',
                'Missed calls auto-convert to text orders',
                'Full SMS ordering with modifiers and special requests',
            ],
            highlighted: true,
            color: 'var(--primary-color)',
        },
        {
            name: 'Settro Scale',
            price: 129,
            description: 'Run re-engagement campaigns with delivery and redemption tracking',
            features: [
                'Everything in Growth',
                'Run targeted re-engagement campaigns across SMS, Facebook, and Instagram',
                'Track campaign delivery and redemption performance',
                'Measure recovered-order trends over time',
                'Priority support',
            ],
            highlighted: false,
            color: 'var(--accent-color)',
        },
    ];

    return (
        <section id="pricing" style={{ padding: '120px 0', position: 'relative' }}>
            {/* Background Glow */}
            <div style={{
                position: 'absolute',
                top: '50%',
                left: '50%',
                transform: 'translate(-50%, -50%)',
                width: '1000px',
                height: '600px',
                background: 'radial-gradient(circle, var(--pricing-glow) 0%, transparent 70%)',
                filter: 'blur(80px)',
                pointerEvents: 'none',
                zIndex: 0,
            }}></div>

            <div className="container" style={{ position: 'relative', zIndex: 1 }}>
                <div className="text-center" style={{ marginBottom: '80px' }}>
                    <h2 style={{ fontSize: 'clamp(2.5rem, 4vw, 3.5rem)', fontWeight: 700, marginBottom: '24px' }}>
                        One flat fee.{' '}
                        <span style={{
                            background: 'linear-gradient(135deg, var(--primary-color), var(--secondary-color))',
                            WebkitBackgroundClip: 'text',
                            WebkitTextFillColor: 'transparent',
                        }}>No per-order commission.</span>
                    </h2>
                    <p className="text-muted" style={{ fontSize: '1.25rem', maxWidth: '600px', margin: '0 auto' }}>
                        Recover missed-order revenue while keeping direct-order margins.
                    </p>
                </div>

                <div style={{
                    display: 'grid',
                    gridTemplateColumns: 'repeat(auto-fit, minmax(300px, 1fr))',
                    gap: '32px',
                    alignItems: 'stretch',
                }}>
                    {tiers.map((tier, index) => (
                        <div
                            key={index}
                            className="glass-card"
                            style={{
                                position: 'relative',
                                overflow: 'hidden',
                                display: 'flex',
                                flexDirection: 'column',
                                padding: '40px 32px',
                                ...(tier.highlighted ? {
                                    border: `1px solid ${tier.color}40`,
                                    boxShadow: `0 0 40px ${tier.color}15, inset 0 1px 0 0 var(--section-border)`,
                                } : {}),
                            }}
                        >
                            {/* Gradient Blob */}
                            <div style={{
                                position: 'absolute',
                                top: '-50px',
                                right: '-50px',
                                width: '150px',
                                height: '150px',
                                background: tier.color,
                                filter: 'blur(80px)',
                                opacity: tier.highlighted ? 0.2 : 0.1,
                                borderRadius: '50%',
                            }}></div>

                            {/* Recommended Badge */}
                            {tier.highlighted && (
                                <div style={{
                                    position: 'absolute',
                                    top: '20px',
                                    right: '20px',
                                    padding: '4px 12px',
                                    background: `linear-gradient(135deg, ${tier.color}, var(--secondary-color))`,
                                    borderRadius: '100px',
                                    fontSize: '0.75rem',
                                    fontWeight: 600,
                                    color: 'white',
                                    letterSpacing: '0.02em',
                                }}>
                                    Recommended
                                </div>
                            )}

                            {/* Plan Name */}
                            <h3 style={{
                                fontSize: '1.25rem',
                                fontWeight: 600,
                                marginBottom: '16px',
                                color: tier.highlighted ? tier.color : 'var(--text-color)',
                            }}>
                                {tier.name}
                            </h3>

                            {/* Price */}
                            <div style={{ marginBottom: '8px', display: 'flex', alignItems: 'baseline', gap: '4px' }}>
                                <span style={{
                                    fontSize: 'clamp(2.5rem, 4vw, 3rem)',
                                    fontWeight: 800,
                                    color: 'var(--text-color)',
                                    lineHeight: 1,
                                }}>
                                    ${tier.price}
                                </span>
                                <span className="text-muted" style={{ fontSize: '1.1rem' }}>/mo</span>
                            </div>

                            {/* Description */}
                            <p className="text-muted" style={{
                                fontSize: '0.95rem',
                                marginBottom: '32px',
                                lineHeight: 1.6,
                            }}>
                                {tier.description}
                            </p>

                            {/* Features List */}
                            <ul style={{
                                listStyle: 'none',
                                padding: 0,
                                display: 'flex',
                                flexDirection: 'column',
                                gap: '16px',
                                marginBottom: '40px',
                                flex: 1,
                            }}>
                                {tier.features.map((feature, fIdx) => (
                                    <li key={fIdx} style={{
                                        display: 'flex',
                                        alignItems: 'flex-start',
                                        gap: '12px',
                                        fontSize: '0.95rem',
                                        color: fIdx === 0 && index > 0 ? 'var(--text-muted)' : 'var(--feature-text)',
                                    }}>
                                        <span style={{
                                            color: fIdx === 0 && index > 0 ? 'var(--text-muted)' : tier.color,
                                            flexShrink: 0,
                                            marginTop: '2px',
                                            fontSize: '0.85rem',
                                        }}>✓</span>
                                        {feature}
                                    </li>
                                ))}
                            </ul>

                            {/* CTA Button */}
                            <AppAttributionLink
                                className={tier.highlighted ? 'btn btn-primary' : 'btn btn-outline'}
                                style={{ width: '100%', padding: '14px 24px' }}
                                targetHref="https://app.settro.net/register"
                            >
                                Get Started
                            </AppAttributionLink>
                        </div>
                    ))}
                </div>

                <p className="text-muted" style={{
                    textAlign: 'center',
                    marginTop: '40px',
                    fontSize: '0.9rem',
                }}>
                    Secure payment powered by Stripe. Month-to-month billing with self-service cancellation.
                </p>
            </div>
        </section>
    );
}
import AppAttributionLink from './AppAttributionLink';
