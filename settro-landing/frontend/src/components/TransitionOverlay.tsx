import { useEffect, useState } from 'react';

export default function TransitionOverlay({ isVisible }: { isVisible: boolean }) {
    const [showCheck, setShowCheck] = useState(false);

    useEffect(() => {
        if (isVisible) {
            // Delay checkmark slightly after overlay appears
            const timer = setTimeout(() => setShowCheck(true), 300);
            return () => clearTimeout(timer);
        } else {
            setShowCheck(false);
        }
    }, [isVisible]);

    return (
        <div style={{
            position: 'absolute',
            top: 0,
            left: 0,
            right: 0,
            bottom: 0,
            background: 'rgba(16, 185, 129, 0.95)',
            backdropFilter: 'blur(8px)',
            zIndex: 50,
            display: 'flex',
            flexDirection: 'column',
            alignItems: 'center',
            justifyContent: 'center',
            opacity: isVisible ? 1 : 0,
            pointerEvents: isVisible ? 'auto' : 'none',
            transition: 'opacity 0.5s ease',
            borderRadius: '32px', // Match phone border radius
        }}>
            <div style={{
                transform: showCheck ? 'scale(1)' : 'scale(0.5)',
                opacity: showCheck ? 1 : 0,
                transition: 'all 0.6s cubic-bezier(0.34, 1.56, 0.64, 1)',
                display: 'flex',
                flexDirection: 'column',
                alignItems: 'center',
                gap: '16px'
            }}>
                <div style={{
                    width: '80px',
                    height: '80px',
                    borderRadius: '50%',
                    background: 'white',
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    color: '#10b981',
                    boxShadow: '0 10px 30px rgba(0,0,0,0.2)'
                }}>
                    <svg width="40" height="40" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round">
                        <polyline points="20 6 9 17 4 12"></polyline>
                    </svg>
                </div>
                <div style={{
                    color: 'white',
                    fontSize: '1.5rem',
                    fontWeight: 700,
                    textShadow: '0 2px 10px rgba(0,0,0,0.1)'
                }}>
                    Settro Activated
                </div>
            </div>
        </div>
    );
}
