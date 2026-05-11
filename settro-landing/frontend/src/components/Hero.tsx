import { useRef, useState, useEffect } from 'react';
import ChaosPhone from './ChaosPhone';
import TransitionOverlay from './TransitionOverlay';
import squareLogo from '../assets/logo-square.svg';
import squareLogoWhite from '../assets/logo-square-white.svg';
import cloverLogo from '../assets/logo-clover.svg';
import cloverLogoWhite from '../assets/logo-clover-white.svg';
import { useTheme } from '../contexts/ThemeContext';

interface HeroProps {
    onVideoClick: () => void;
}

// Internal component for animated bubbles
function Bubble({
    children,
    style,
    isVisible
}: {
    children: React.ReactNode;
    style: React.CSSProperties;
    isVisible: boolean;
}) {
    return (
        <div style={{
            ...style,
            transform: `${style.transform || ''} scale(${isVisible ? 1 : 0})`,
            opacity: isVisible ? 1 : 0,
            transition: 'transform 0.5s cubic-bezier(0.34, 1.56, 0.64, 1), opacity 0.3s ease',
        }}>
            {children}
        </div>
    );
}

export default function Hero({ onVideoClick }: HeroProps) {
    const { theme } = useTheme();
    const phoneRef = useRef<HTMLDivElement>(null);

    // Animation State
    const [isChaosMode, setIsChaosMode] = useState(true);
    const [showOverlay, setShowOverlay] = useState(false);

    // Notification Manager State
    const [notification, setNotification] = useState<{
        type: 'order' | 'money';
        amount?: number;
        position: React.CSSProperties;
    } | null>(null);
    const [isBubbleVisible, setIsBubbleVisible] = useState(false);

    // Storytelling Animation Loop
    useEffect(() => {
        let timeoutId: ReturnType<typeof setTimeout>;

        const runSequence = () => {
            // 1. Start in Chaos Mode (Red)
            setIsChaosMode(true);
            setShowOverlay(false);

            // 2. After 7s, show Transition Overlay (Green)
            timeoutId = setTimeout(() => {
                setShowOverlay(true);

                // 3. After 1.5s (overlay fully visible), switch to Control Mode (Blue)
                setTimeout(() => {
                    setIsChaosMode(false);

                    // 4. After another 1.5s, hide overlay to reveal Control Mode
                    setTimeout(() => {
                        setShowOverlay(false);

                        // 5. Stay in Control Mode for 12s, then restart loop
                        setTimeout(() => {
                            runSequence();
                        }, 12000);

                    }, 1500);
                }, 1500);
            }, 7000);
        };

        // Start the sequence
        runSequence();

        return () => clearTimeout(timeoutId);
    }, []);

    // Bubble Animation Logic (Only active in Control Mode)
    useEffect(() => {
        if (isChaosMode || showOverlay) {
            setIsBubbleVisible(false);
            return;
        }

        let timeoutId: ReturnType<typeof setTimeout>;

        const showBubble = () => {
            // Generate new notification
            const isMoney = Math.random() > 0.4; // 60% chance of money
            const amount = Math.floor(Math.random() * (50 - 20 + 1)) + 20;

            const zones = [
                { top: '15%', right: '-30px', transform: 'translateZ(40px)' },
                { bottom: '20%', left: '-30px', transform: 'translateZ(60px)' },
                { top: '40%', right: '-45px', transform: 'translateZ(20px)' },
                { bottom: '30%', right: '-40px', transform: 'translateZ(50px)' },
                { top: '25%', left: '-40px', transform: 'translateZ(30px)' },
                { bottom: '45%', left: '-35px', transform: 'translateZ(45px)' }
            ];
            const position = zones[Math.floor(Math.random() * zones.length)];

            setNotification({
                type: isMoney ? 'money' : 'order',
                amount,
                position
            });
            setIsBubbleVisible(true);

            // Schedule hide
            const duration = Math.random() * 2000 + 2000; // 2-4s visible
            timeoutId = setTimeout(hideBubble, duration);
        };

        const hideBubble = () => {
            setIsBubbleVisible(false);

            // Schedule next show
            const delay = Math.random() * 1500 + 500; // 0.5-2s delay
            timeoutId = setTimeout(showBubble, delay);
        };

        // Start loop
        timeoutId = setTimeout(showBubble, 500);

        return () => clearTimeout(timeoutId);
    }, [isChaosMode, showOverlay]);

    return (
        <section className="hero-section" style={{
            minHeight: 'calc(100vh - 85px)',
            position: 'relative',
            overflow: 'hidden'
        }}>
            {/* Background Glows */}
            <div style={{
                position: 'absolute',
                top: '-20%',
                left: '50%',
                transform: 'translateX(-50%)',
                width: '1400px',
                height: '1000px',
                background: 'radial-gradient(circle, var(--hero-glow) 0%, rgba(0,0,0,0) 70%)',
                filter: 'blur(120px)',
                zIndex: 0,
                pointerEvents: 'none',
                mixBlendMode: 'var(--glow-blend)' as any
            }}></div>

            <div className="container" style={{ position: 'relative', zIndex: 1 }}>
                <div className="hero-grid">

                    {/* Left Column: Copy */}
                    <div className="hero-copy">
                        {/* Badge */}
                        <div className="animate-slide-up" style={{
                            display: 'inline-flex',
                            alignItems: 'center',
                            gap: '8px',
                            padding: '8px 16px',
                            background: 'var(--badge-bg)',
                            border: '1px solid var(--badge-border)',
                            borderRadius: '100px',
                            marginBottom: '32px',
                            backdropFilter: 'blur(8px)'
                        }}>
                            <span style={{
                                width: '8px',
                                height: '8px',
                                background: 'var(--hero-dot)',
                                borderRadius: '50%',
                                boxShadow: '0 0 12px var(--hero-dot)'
                            }}></span>
                            <span className="shimmer" style={{
                                fontSize: '0.875rem',
                                fontWeight: 500,
                                color: 'var(--text-label)'
                            }}>AI Ordering for Restaurants</span>
                        </div>

                        {/* POS Badge */}
                        <div className="animate-slide-up" style={{
                            display: 'inline-flex',
                            alignItems: 'center',
                            gap: '8px',
                            padding: '8px 16px',
                            background: 'rgba(255, 107, 0, 0.06)',
                            border: '1px solid rgba(255, 107, 0, 0.2)',
                            borderRadius: '100px',
                            marginBottom: '32px',
                            marginLeft: '12px',
                            backdropFilter: 'blur(8px)'
                        }}>
                            <span style={{
                                fontSize: '0.875rem',
                                fontWeight: 500,
                                color: '#ff6b00'
                            }}>Works with</span>
                            <img src={theme === 'dark' ? squareLogoWhite : squareLogo} alt="Square" style={{ height: '16px', width: 'auto' }} />
                            <span style={{ color: '#ff6b00', fontWeight: 700, lineHeight: 1 }}>+</span>
                            <img src={theme === 'dark' ? cloverLogoWhite : cloverLogo} alt="Clover" style={{ height: '16px', width: 'auto' }} />
                        </div>

                        {/* Headline */}
                        <h1 className="animate-slide-up delay-100 hero-heading" style={{
                            fontSize: 'clamp(2.8rem, 6.2vw, 5.2rem)',
                            fontWeight: 800,
                            marginBottom: '24px',
                            lineHeight: 1.02,
                            letterSpacing: '-0.03em',
                            background: 'linear-gradient(180deg, var(--heading-gradient-start) 0%, var(--heading-gradient-end) 100%)',
                            WebkitBackgroundClip: 'text',
                            WebkitTextFillColor: 'transparent',
                            textShadow: '0 2px 8px rgba(0,0,0,0.16)'
                        }}>
                            Miss fewer orders.<br /><span style={{
                                background: 'linear-gradient(to right, var(--primary-gradient-start), var(--primary-gradient-end))',
                                WebkitBackgroundClip: 'text',
                                WebkitTextFillColor: 'transparent',
                                WebkitBoxDecorationBreak: 'clone',
                                boxDecorationBreak: 'clone'
                            }}>Get more sales.</span>
                        </h1>

                        {/* Subheadline */}
                        <p className="animate-slide-up delay-200 text-muted hero-subheadline" style={{
                            fontSize: '1.25rem',
                            marginBottom: '16px',
                            lineHeight: 1.6,
                            maxWidth: '540px'
                        }}>
                            Settro's AI texts back missed callers, takes orders by text message, Facebook, & Instagram, and sends each one straight to your POS. It also helps create promo videos that lead to real orders.
                        </p>

                        <div className="animate-slide-up delay-200 hero-evidence">
                            <span className="hero-evidence-label" style={{ fontSize: '0.78rem', color: 'var(--text-reassurance)', textTransform: 'uppercase', letterSpacing: '0.05em', fontWeight: 600 }}>
                                Evidence-backed
                            </span>
                            <ul className="hero-inline-list hero-evidence-list">
                                <li>
                                    <a href="https://restaurant.org/research-and-media/research/restaurant-economic-insights/" target="_blank" rel="noopener noreferrer">
                                        NRA insights
                                    </a>
                                </li>
                                <li>
                                    <a href="https://hai.stanford.edu/ai-index/2025-ai-index-report" target="_blank" rel="noopener noreferrer">
                                        Stanford AI Index 2025
                                    </a>
                                </li>
                                <li>
                                    <a href="/social-media-ordering-for-restaurants" target="_blank" rel="noopener noreferrer">
                                        Social ordering workflow
                                    </a>
                                </li>
                            </ul>
                        </div>
                        <p className="animate-slide-up delay-200 hero-expert-signal" style={{ marginBottom: '18px', color: 'var(--text-muted)', fontSize: '0.78rem', lineHeight: 1.35 }}>
                            Expert signal: "The fundamentals of the restaurant industry are strong."
                            {' '}<a href="https://www.restaurant.org/research-and-media/media/press-releases/restaurant-industry-poised-for-growth-in-2025-industry-expected-to-employ-15-9-million-people-and-r/" target="_blank" rel="noopener noreferrer" style={{ color: 'inherit' }}>
                                National Restaurant Association CEO, 2025
                            </a>
                        </p>

                        {/* Reassurance Line */}
                        <div className="animate-slide-up delay-200 guarantee-chip hero-guarantee">
                            <span className="guarantee-chip-icon" aria-hidden="true">✓</span>
                            <span>Talk to us about onboarding performance expectations for your location</span>
                        </div>

                        {/* CTA Buttons */}
                        <div className="animate-slide-up delay-300 flex gap-md" style={{ marginBottom: '40px', position: 'relative', zIndex: 10 }}>
                            <AppAttributionLink className="btn btn-primary" targetHref="https://app.settro.net/register">
                                Get Started
                            </AppAttributionLink>
                            <button className="btn btn-outline" style={{ display: 'flex', alignItems: 'center', gap: '8px' }} onClick={onVideoClick}>
                                <svg width="20" height="20" viewBox="0 0 24 24" fill="currentColor">
                                    <path d="M8 5v14l11-7z" />
                                </svg>
                                See How It Works
                            </button>
                        </div>

                        {/* Stats */}
                        <div className="animate-slide-up delay-300 hero-stats" style={{
                            display: 'grid',
                            gridTemplateColumns: 'repeat(auto-fit, minmax(100px, 1fr))',
                            gap: '24px',
                            borderTop: '1px solid var(--glass-border)',
                            paddingTop: '32px'
                        }}>
                            {[
                                { val: 'Recover', label: 'Missed-Order Revenue' },
                                { val: 'Create', label: 'Reels That Drive DMs' },
                                { val: '0%', label: 'Per-Order Commission' }
                            ].map((stat, i) => (
                                <div key={i}>
                                    <div style={{ fontSize: stat.val.length > 8 ? '1.5rem' : '1.75rem', fontWeight: 700, color: 'var(--text-color)', marginBottom: '4px' }}>{stat.val}</div>
                                    <div className="text-muted" style={{ fontSize: '0.875rem', fontWeight: 500 }}>{stat.label}</div>
                                </div>
                            ))}
                        </div>
                    </div>

                    {/* Right Column: Product Visualization */}
                    <div className="animate-slide-up delay-200 animate-float" style={{ position: 'relative', perspective: '1000px', display: 'flex', flexDirection: 'column', alignItems: 'center' }}>

                        {/* Phone Frame */}
                        <div style={{
                            background: '#000',
                            border: '8px solid #1a1a1a',
                            borderRadius: '48px',
                            padding: '16px',
                            boxShadow: '0 50px 100px -20px rgba(0, 0, 0, 0.7), 0 0 0 2px rgba(255, 255, 255, 0.1)',
                            maxWidth: '380px',
                            width: '100%',
                            position: 'relative',
                            transform: 'rotateY(-10deg) rotateX(5deg)',
                            transformStyle: 'preserve-3d', // Enable 3D for children
                            transition: 'transform 0.5s cubic-bezier(0.4, 0, 0.2, 1)'
                        }}
                            ref={phoneRef}
                            onMouseMove={(e) => {
                                const el = e.currentTarget;
                                el.style.transform = 'rotateY(0deg) rotateX(0deg) scale(1.02)';
                            }}
                            onMouseLeave={(e) => {
                                const el = e.currentTarget;
                                el.style.transform = 'rotateY(-10deg) rotateX(5deg)';
                            }}
                        >
                            {/* Notch */}
                            <div style={{
                                position: 'absolute',
                                top: '0',
                                left: '50%',
                                transform: 'translateX(-50%)',
                                width: '120px',
                                height: '30px',
                                background: '#1a1a1a',
                                borderBottomLeftRadius: '16px',
                                borderBottomRightRadius: '16px',
                                zIndex: 20
                            }}></div>

                            {/* Screen Content */}
                            <div style={{
                                background: isChaosMode
                                    ? 'linear-gradient(180deg, #1a0505 0%, #000000 100%)'
                                    : 'linear-gradient(180deg, #111 0%, #050505 100%)',
                                borderRadius: '32px',
                                height: '700px',
                                padding: '30px 20px 20px',
                                position: 'relative',
                                overflow: 'hidden',
                                display: 'flex',
                                flexDirection: 'column',
                                transition: 'background 1s ease'
                            }}>
                                {/* Transition Overlay */}
                                <TransitionOverlay isVisible={showOverlay} />

                                {isChaosMode ? (
                                    <ChaosPhone isActive={isChaosMode} />
                                ) : (
                                    // Normal Mode Content
                                    <>
                                        {/* Header */}
                                        <div className="animate-fade-in" style={{
                                            display: 'flex',
                                            alignItems: 'center',
                                            gap: '12px',
                                            marginBottom: '20px',
                                            borderBottom: '1px solid rgba(255,255,255,0.05)',
                                            paddingBottom: '16px',
                                            flexShrink: 0
                                        }}>
                                            <div style={{
                                                width: '44px',
                                                height: '44px',
                                                borderRadius: '50%',
                                                background: 'linear-gradient(135deg, #ef4444, #f97316)',
                                                display: 'flex',
                                                alignItems: 'center',
                                                justifyContent: 'center',
                                                fontSize: '1.4rem',
                                                boxShadow: '0 4px 12px rgba(239, 68, 68, 0.3)'
                                            }}>🍕</div>
                                            <div>
                                                <div style={{ fontWeight: 600, color: 'white', fontSize: '1.1rem' }}>Pizza Parlor</div>
                                                <div style={{ fontSize: '0.8rem', color: '#10b981', display: 'flex', alignItems: 'center', gap: '4px' }}>
                                                    <span style={{ width: '6px', height: '6px', borderRadius: '50%', background: '#10b981' }}></span>
                                                    Active Now
                                                </div>
                                            </div>
                                        </div>

                                        {/* Chat Area */}
                                        <div className="no-scrollbar animate-fade-in" style={{
                                            display: 'flex',
                                            flexDirection: 'column',
                                            gap: '12px',
                                            paddingBottom: '100px',
                                            flex: 1,
                                            overflowY: 'auto'
                                        }}>
                                            <div className="chat-bubble received">
                                                Hi! Pizza Parlor here. Missed your call. Reply to continue your order by text.
                                            </div>
                                            <div className="chat-bubble sent">
                                                I'd like to order.
                                            </div>
                                            <div className="chat-bubble received">
                                                Great! We have pizza, wings, and subs. What can I get for you?
                                            </div>
                                            <div className="chat-bubble sent">
                                                Large pepperoni pizza and 10 wings.
                                            </div>
                                            <div className="chat-bubble received">
                                                Got it. Large Pepperoni ($18) and 10 Wings ($12). Anything else?
                                            </div>
                                        </div>

                                        {/* Input Area */}
                                        <div className="animate-fade-in" style={{
                                            position: 'absolute',
                                            bottom: '20px',
                                            left: '20px',
                                            right: '20px',
                                            background: 'rgba(255, 255, 255, 0.08)',
                                            borderRadius: '9999px',
                                            padding: '14px 20px',
                                            display: 'flex',
                                            alignItems: 'center',
                                            justifyContent: 'space-between',
                                            backdropFilter: 'blur(10px)'
                                        }}>
                                            <span style={{ color: 'var(--text-muted)', fontSize: '0.9rem' }}>AI taking order...</span>
                                            <div style={{ display: 'flex', gap: '4px' }}>
                                                <div style={{ width: '6px', height: '6px', background: '#3b82f6', borderRadius: '50%' }}></div>
                                                <div style={{ width: '6px', height: '6px', background: '#3b82f6', borderRadius: '50%', opacity: 0.6 }}></div>
                                                <div style={{ width: '6px', height: '6px', background: '#3b82f6', borderRadius: '50%', opacity: 0.3 }}></div>
                                            </div>
                                        </div>
                                    </>
                                )}
                            </div>

                            {/* FOMO Bubbles (Inside Phone Container for 3D Transform) */}
                            {!isChaosMode && !showOverlay && notification && (
                                <Bubble
                                    isVisible={isBubbleVisible}
                                    style={{
                                        position: 'absolute',
                                        ...notification.position,
                                        background: notification.type === 'order'
                                            ? 'rgba(16, 185, 129, 0.15)'
                                            : 'rgba(59, 130, 246, 0.15)',
                                        backdropFilter: 'blur(12px)',
                                        border: notification.type === 'order'
                                            ? '1px solid rgba(16, 185, 129, 0.3)'
                                            : '1px solid rgba(59, 130, 246, 0.3)',
                                        borderRadius: '50%',
                                        width: notification.type === 'order' ? '60px' : '70px',
                                        height: notification.type === 'order' ? '60px' : '70px',
                                        display: 'flex',
                                        flexDirection: 'column',
                                        alignItems: 'center',
                                        justifyContent: 'center',
                                        color: notification.type === 'order' ? '#10b981' : '#60a5fa',
                                        boxShadow: notification.type === 'order'
                                            ? '0 10px 30px -10px rgba(16, 185, 129, 0.4)'
                                            : '0 10px 30px -10px rgba(59, 130, 246, 0.4)',
                                        zIndex: 30,
                                    }}
                                >
                                    {notification.type === 'order' ? (
                                        <span style={{ fontSize: '1.8rem' }}>🛍️</span>
                                    ) : (
                                        <>
                                            <span style={{ fontSize: '1.2rem', marginBottom: '2px' }}>💰</span>
                                            <span style={{ fontSize: '0.7rem', fontWeight: 700 }}>+${notification.amount}</span>
                                        </>
                                    )}
                                </Bubble>
                            )}
                        </div>
                    </div>
                </div>
            </div>
        </section>
    );
}
import AppAttributionLink from './AppAttributionLink';
