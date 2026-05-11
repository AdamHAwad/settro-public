import { useState, useEffect } from 'react';

export default function ChaosPhone({ isActive }: { isActive: boolean }) {
    const [missedCalls, setMissedCalls] = useState<number[]>([]);
    const [revenueLost, setRevenueLost] = useState(0);

    useEffect(() => {
        if (!isActive) {
            setMissedCalls([]);
            setRevenueLost(0);
            return;
        }

        // Animate missed calls popping in
        let callCount = 0;
        const maxCalls = 5;
        const callInterval = setInterval(() => {
            if (callCount < maxCalls) {
                setMissedCalls(prev => [...prev, callCount]);
                callCount++;
            } else {
                clearInterval(callInterval);
            }
        }, 800); // Add a new call every 800ms

        // Animate revenue loss counter
        // Target: ~$27,000 over ~5-6 seconds
        const targetRevenue = 27000;
        const duration = 5000;
        const steps = 50;
        const increment = targetRevenue / steps;
        const stepTime = duration / steps;

        let currentRevenue = 0;
        const revenueInterval = setInterval(() => {
            if (currentRevenue < targetRevenue) {
                currentRevenue += increment;
                // Add some randomness to the increment for realism
                const randomFactor = Math.random() * 0.5 + 0.75;
                setRevenueLost(Math.min(Math.floor(currentRevenue * randomFactor), targetRevenue));
            } else {
                clearInterval(revenueInterval);
            }
        }, stepTime);

        return () => {
            clearInterval(callInterval);
            clearInterval(revenueInterval);
        };
    }, [isActive]);

    return (
        <div style={{
            paddingTop: '40px',
            display: 'flex',
            flexDirection: 'column',
            gap: '12px',
            height: '100%',
            position: 'relative'
        }}>
            {missedCalls.map((i) => (
                <div key={i} className="animate-pop-in" style={{
                    background: 'rgba(239, 68, 68, 0.1)',
                    border: '1px solid rgba(239, 68, 68, 0.2)',
                    borderRadius: '12px',
                    padding: '16px',
                    display: 'flex',
                    alignItems: 'center',
                    gap: '12px',
                    animation: 'popIn 0.5s cubic-bezier(0.34, 1.56, 0.64, 1) forwards',
                    opacity: 0,
                    transform: 'scale(0.8)'
                }}>
                    <div style={{
                        width: '40px',
                        height: '40px',
                        borderRadius: '50%',
                        background: 'rgba(239, 68, 68, 0.2)',
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'center',
                        color: '#ef4444',
                        flexShrink: 0
                    }}>
                        <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                            <path d="M22 16.92v3a2 2 0 0 1-2.18 2 19.79 19.79 0 0 1-8.63-3.07 19.5 19.5 0 0 1-6-6 19.79 19.79 0 0 1-3.07-8.67A2 2 0 0 1 4.11 2h3a2 2 0 0 1 2 1.72 12.84 12.84 0 0 0 .7 2.81 2 2 0 0 1-.45 2.11L8.09 9.91a16 16 0 0 0 6 6l1.27-1.27a2 2 0 0 1 2.11-.45 12.84 12.84 0 0 0 2.81.7A2 2 0 0 1 22 16.92z"></path>
                            <line x1="23" y1="1" x2="1" y2="23"></line>
                        </svg>
                    </div>
                    <div>
                        <div style={{ color: '#ef4444', fontWeight: 600 }}>Missed Call</div>
                        <div style={{ color: '#9ca3af', fontSize: '0.8rem' }}>
                            {2 + i} mins ago • No voicemail
                        </div>
                    </div>
                </div>
            ))}

            <div style={{
                textAlign: 'center',
                marginTop: 'auto',
                marginBottom: '40px',
                display: 'flex',
                flexDirection: 'column',
                alignItems: 'center',
                gap: '8px'
            }}>
                <div style={{ color: '#ef4444', fontWeight: 600, fontSize: '0.9rem', opacity: 0.8 }}>
                    POTENTIAL REVENUE LOST
                </div>
                <div style={{
                    color: '#ef4444',
                    fontWeight: 800,
                    fontSize: '2.5rem',
                    fontVariantNumeric: 'tabular-nums',
                    textShadow: '0 4px 12px rgba(239, 68, 68, 0.3)'
                }}>
                    ${revenueLost.toLocaleString()}
                </div>
            </div>

            <style>{`
                @keyframes popIn {
                    0% { opacity: 0; transform: scale(0.8); }
                    100% { opacity: 1; transform: scale(1); }
                }
            `}</style>
        </div>
    );
}
