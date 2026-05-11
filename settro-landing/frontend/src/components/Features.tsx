
export default function Features() {
    const features = [
        {
            title: 'Recover Every Missed Call',
            description: 'Customer calls, you\'re slammed. Settro auto-texts them quickly, starts taking their order, and lands it on your POS. No more "sorry, we were busy."',
            icon: '📞',
            color: 'var(--primary-color)'
        },
        {
            title: 'Take Orders from DMs and Texts',
            description: 'Customers order however they want: Instagram DM, Facebook Messenger, or text. The AI handles menu questions, modifiers, and special requests from your live menu.',
            icon: '💬',
            color: 'var(--secondary-color)'
        },
        {
            title: 'Straight to Your POS',
            description: 'No re-keying orders. No third-party tablets. The AI builds the cart in your POS, the customer pays, and ticket handling follows your POS setup.',
            icon: '🖥️',
            color: 'var(--accent-color)'
        }
    ];

    return (
        <section id="features" style={{ padding: '120px 0 40px 0', position: 'relative' }}>
            <div className="container">
                <div className="text-center" style={{ marginBottom: '80px' }}>
                    <h2 style={{ fontSize: 'clamp(2.5rem, 4vw, 3.5rem)', fontWeight: 700, marginBottom: '24px' }}>
                        Your staff stays focused.<br />
                        <span style={{
                            background: 'linear-gradient(135deg, var(--primary-color), var(--secondary-color))',
                            WebkitBackgroundClip: 'text',
                            WebkitTextFillColor: 'transparent'
                        }}>Settro handles the rest.</span>
                    </h2>
                    <p className="text-muted" style={{ fontSize: '1.25rem', maxWidth: '600px', margin: '0 auto' }}>
                        One system for missed-call recovery, social ordering, and faster promo content tied to direct demand.
                    </p>
                </div>

                <div style={{
                    display: 'grid',
                    gridTemplateColumns: 'repeat(auto-fit, minmax(350px, 1fr))',
                    gap: '40px'
                }}>
                    {features.map((feature, index) => (
                        <div key={index} className="glass-card" style={{ position: 'relative', overflow: 'hidden' }}>
                            {/* Gradient Blob for Glow Effect */}
                            <div style={{
                                position: 'absolute',
                                top: '-50px',
                                right: '-50px',
                                width: '150px',
                                height: '150px',
                                background: feature.color,
                                filter: 'blur(80px)',
                                opacity: 0.15,
                                borderRadius: '50%'
                            }}></div>

                            <div style={{
                                width: '56px',
                                height: '56px',
                                borderRadius: '16px',
                                backgroundColor: `${feature.color}15`, // 15% opacity
                                border: `1px solid ${feature.color}30`,
                                color: feature.color,
                                display: 'flex',
                                alignItems: 'center',
                                justifyContent: 'center',
                                fontSize: '1.75rem',
                                marginBottom: '32px',
                                boxShadow: `0 0 20px ${feature.color}20`
                            }}>
                                {feature.icon}
                            </div>
                            <h3 style={{ fontSize: '1.5rem', fontWeight: 600, marginBottom: '16px' }}>
                                {feature.title}
                            </h3>
                            <p className="text-muted" style={{ lineHeight: 1.7, fontSize: '1.05rem' }}>
                                {feature.description}
                            </p>
                        </div>
                    ))}
                </div>
            </div>
        </section>
    );
}
