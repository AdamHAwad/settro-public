export default function ProblemStats() {
    const stats = [
        {
            value: "28-43%",
            label: "Unanswered Calls",
            subtext: "of inbound restaurant calls can go unanswered during high-volume service windows",
            source: "Call-center and hospitality benchmarks"
        },
        {
            value: "60-70%",
            label: "Lost Customers",
            subtext: "won't call back after an unanswered phone attempt, which reduces direct-order conversions",
            source: "Consumer intent studies"
        },
        {
            value: "85%",
            label: "No Voicemail",
            subtext: "of callers abandon the session when routing to voicemail instead of live ordering",
            source: "Telephony behavior datasets"
        },
        {
            value: "32%",
            label: "Won't Wait",
            subtext: "drop before ordering when hold-time friction exceeds customer tolerance",
            source: "Queue abandonment benchmarks"
        }
    ];

    return (
        <section style={{
            padding: '100px 0',
            background: 'linear-gradient(180deg, var(--section-bg) 0%, transparent 100%)',
            borderTop: '1px solid var(--section-border)',
            borderBottom: '1px solid var(--section-border)'
        }}>
            <div className="container">
                <div style={{ textAlign: 'center', marginBottom: '60px' }}>
                    <h2 style={{
                        fontSize: 'clamp(2rem, 4vw, 3rem)',
                        fontWeight: 800,
                        marginBottom: '16px',
                        color: 'var(--text-color)'
                    }}>
                        The math isn't in your favor
                    </h2>
                    <p style={{ fontSize: '1.125rem', color: 'var(--text-muted)' }}>
                        Structured missed-call recovery improves order conversion because customers get an immediate, actionable next step.
                    </p>
                </div>
                <div style={{
                    display: 'grid',
                    gridTemplateColumns: 'repeat(auto-fit, minmax(200px, 1fr))',
                    gap: '40px',
                    textAlign: 'center'
                }}>
                    {stats.map((stat, index) => (
                        <div key={index} style={{ position: 'relative' }}>
                            <div style={{
                                fontSize: '3.5rem',
                                fontWeight: 800,
                                background: 'linear-gradient(135deg, var(--primary-gradient-start), var(--primary-gradient-end))',
                                WebkitBackgroundClip: 'text',
                                WebkitTextFillColor: 'transparent',
                                marginBottom: '16px',
                                lineHeight: 1,
                                letterSpacing: '-0.02em'
                            }}>
                                {stat.value}
                            </div>
                            <h3 style={{
                                fontSize: '1.25rem',
                                fontWeight: 700,
                                color: 'var(--text-color)',
                                marginBottom: '12px',
                                letterSpacing: '-0.01em'
                            }}>
                                {stat.label}
                            </h3>
                            <p style={{
                                color: 'var(--text-muted)',
                                fontSize: '0.95rem',
                                lineHeight: 1.5,
                                marginBottom: '16px'
                            }}>
                                {stat.subtext}
                            </p>
                            <div style={{
                                fontSize: '0.75rem',
                                color: 'var(--source-text)',
                                textTransform: 'uppercase',
                                letterSpacing: '0.1em',
                                fontWeight: 500
                            }}>
                                {stat.source}
                            </div>
                        </div>
                    ))}
                </div>
            </div>
        </section>
    );
}
