interface FinalCTAProps {
    onContactClick: () => void;
}

export default function FinalCTA({ onContactClick }: FinalCTAProps) {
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
                background: 'radial-gradient(circle, rgba(59, 130, 246, 0.1) 0%, transparent 70%)',
                zIndex: -1
            }}></div>

            <div className="container" style={{ textAlign: 'center', maxWidth: '800px' }}>
                <div className="animate-slide-up" style={{
                    display: 'inline-block',
                    padding: '8px 16px',
                    background: 'rgba(16, 185, 129, 0.1)',
                    border: '1px solid rgba(16, 185, 129, 0.2)',
                    borderRadius: '100px',
                    color: '#10b981',
                    fontSize: '0.875rem',
                    fontWeight: 600,
                    marginBottom: '24px'
                }}>
                    Don't Let Another Day of Revenue Slip Away
                </div>

                <h2 className="animate-slide-up delay-100" style={{
                    fontSize: 'clamp(2.5rem, 5vw, 4rem)',
                    fontWeight: 800,
                    marginBottom: '24px',
                    lineHeight: 1.1
                }}>
                    From Missed Call to <br />
                    <span style={{
                        background: 'linear-gradient(135deg, #3b82f6, #8b5cf6)',
                        WebkitBackgroundClip: 'text',
                        WebkitTextFillColor: 'transparent'
                    }}>Confirmed Order</span>
                </h2>

                <p className="animate-slide-up delay-200" style={{
                    fontSize: '1.25rem',
                    color: 'var(--text-muted)',
                    marginBottom: '40px',
                    lineHeight: 1.6
                }}>
                    AI captures every missed call and converts them to text orders. Smart automations turn customers into 5-star reviewers. Simple setup, fast ROI, month-to-month.
                </p>

                <div className="animate-slide-up delay-300">
                    <button className="btn btn-primary" style={{ padding: '20px 60px', fontSize: '1.25rem' }} onClick={onContactClick}>
                        Contact Us
                    </button>
                </div>

                <div className="animate-slide-up delay-300" style={{
                    display: 'flex',
                    justifyContent: 'center',
                    gap: '32px',
                    marginTop: '40px',
                    color: 'var(--text-muted)',
                    fontSize: '0.9rem',
                    flexWrap: 'wrap'
                }}>
                    <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                        <span style={{ color: '#10b981' }}>✓</span> Quick Setup
                    </div>
                    <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                        <span style={{ color: '#10b981' }}>✓</span> Month-to-Month
                    </div>
                    <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                        <span style={{ color: '#10b981' }}>✓</span> Fast ROI
                    </div>
                </div>
            </div>
        </section>
    );
}
