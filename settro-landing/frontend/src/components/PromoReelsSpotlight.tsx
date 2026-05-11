import { memo, useState, useEffect, useRef } from 'react';

interface PromoReelsSpotlightProps {
    onVideoClick: () => void;
}

const PromoReelsSpotlight = memo(({ onVideoClick }: PromoReelsSpotlightProps) => {
    const [sliderPos, setSliderPos] = useState(50);
    const [activeIndex, setActiveIndex] = useState(0);
    const timerRef = useRef<ReturnType<typeof setInterval> | null>(null);

    const mediaSource = [
        { id: 1, image: '/promo-reels-image.jpg', video: '/promo-reels-video-1.mp4' },
        { id: 2, image: '/promo-reels-image-2.webp', video: '/promo-reels-video-2.mp4' },
        { id: 3, image: '/promo-reels-image-3.jpg', video: '/promo-reels-video-3.mp4' }
    ];

    const startTimer = () => {
        if (timerRef.current) clearInterval(timerRef.current);
        timerRef.current = setInterval(() => {
            setActiveIndex((prev) => (prev + 1) % mediaSource.length);
        }, 5000); // 5 seconds per media
    };

    useEffect(() => {
        startTimer();
        return () => {
            if (timerRef.current) clearInterval(timerRef.current);
        };
    }, []);

    const handleDotClick = (index: number) => {
        setActiveIndex(index);
        startTimer(); // Reset timer on manual interaction
    };

    return (
        <section id="promo-reels" style={{ padding: '80px 0', position: 'relative', overflow: 'hidden' }}>
            {/* Background Glow Effects */}
            <div className="bg-glow glow-purple" style={{ top: '10%', left: '-10%', opacity: 0.15 }}></div>
            <div className="bg-glow glow-blue" style={{ bottom: '0', right: '-5%', opacity: 0.12 }}></div>

            <div className="container" style={{ position: 'relative', zIndex: 1 }}>
                <div style={{
                    display: 'grid',
                    gridTemplateColumns: 'repeat(auto-fit, minmax(320px, 1fr))',
                    gap: '60px',
                    alignItems: 'center'
                }}>

                    {/* Left Side: Copy & CTA */}
                    <div className="animate-slide-up" style={{ maxWidth: '580px' }}>
                        <div style={{
                            display: 'inline-flex',
                            alignItems: 'center',
                            gap: '8px',
                            padding: '8px 16px',
                            background: 'var(--badge-bg)',
                            border: '1px solid var(--badge-border)',
                            borderRadius: '100px',
                            marginBottom: '24px',
                            backdropFilter: 'blur(8px)'
                        }}>
                            <span style={{
                                width: '8px',
                                height: '8px',
                                background: 'linear-gradient(135deg, #8B5CF6, #3B82F6)',
                                borderRadius: '50%',
                                boxShadow: '0 0 12px rgba(139, 92, 246, 0.6)'
                            }}></span>
                            <span className="shimmer" style={{
                                fontSize: '0.875rem',
                                fontWeight: 500,
                                color: 'var(--text-label)'
                            }}>AI Video Creator</span>
                        </div>

                        <h2 style={{
                            fontSize: 'clamp(2.5rem, 5vw, 3.5rem)',
                            fontWeight: 700,
                            lineHeight: 1.1,
                            marginBottom: '24px',
                            letterSpacing: '-0.02em'
                        }}>
                            Turn menu photos into{' '}
                            <span style={{
                                background: 'linear-gradient(to right, var(--primary-gradient-start), var(--primary-gradient-end))',
                                WebkitBackgroundClip: 'text',
                                WebkitTextFillColor: 'transparent'
                            }}>
                                cinematic reels.
                            </span>
                        </h2>

                        <p className="text-muted" style={{
                            fontSize: '1.2rem',
                            lineHeight: 1.6,
                            marginBottom: '40px'
                        }}>
                            Upload a single photo from your phone, and Settro's AI turns it into a short-form promo reel you can publish to Instagram and Facebook without waiting on repeated outside editing for routine content.
                        </p>

                        <div style={{ display: 'flex', flexDirection: 'column', gap: '20px', marginBottom: '40px' }}>
                            <div style={{ display: 'flex', alignItems: 'flex-start', gap: '16px' }}>
                                <div style={{
                                    width: '32px',
                                    height: '32px',
                                    borderRadius: '50%',
                                    background: 'var(--success-bg)',
                                    color: 'var(--success-text)',
                                    display: 'flex',
                                    alignItems: 'center',
                                    justifyContent: 'center',
                                    flexShrink: 0,
                                    marginTop: '4px'
                                }}>✓</div>
                                <div>
                                    <h4 style={{ fontSize: '1.1rem', fontWeight: 600, marginBottom: '4px' }}>Zero Editing Skills Needed</h4>
                                    <p className="text-muted" style={{ fontSize: '0.95rem', margin: 0 }}>The AI handles panning, zooming, and trending transitions automatically.</p>
                                </div>
                            </div>

                            <div style={{ display: 'flex', alignItems: 'flex-start', gap: '16px' }}>
                                <div style={{
                                    width: '32px',
                                    height: '32px',
                                    borderRadius: '50%',
                                    background: 'var(--success-bg)',
                                    color: 'var(--success-text)',
                                    display: 'flex',
                                    alignItems: 'center',
                                    justifyContent: 'center',
                                    flexShrink: 0,
                                    marginTop: '4px'
                                }}>✓</div>
                                <div>
                                    <h4 style={{ fontSize: '1.1rem', fontWeight: 600, marginBottom: '4px' }}>Publish Directly to Social</h4>
                                    <p className="text-muted" style={{ fontSize: '0.95rem', margin: 0 }}>Push your new reels instantly to Instagram and Facebook directly from your Settro dashboard.</p>
                                </div>
                            </div>
                        </div>

                        <button
                            onClick={onVideoClick}
                            className="btn btn-primary"
                            style={{
                                padding: '16px 32px',
                                fontSize: '1.1rem'
                            }}
                        >
                            See How It Works <span style={{ marginLeft: '8px' }}>→</span>
                        </button>
                    </div>

                    {/* Right Side: Media Display */}
                    <div
                        className="animate-slide-up delay-200"
                        style={{ position: 'relative', display: 'flex', justifyContent: 'center', minHeight: '600px' }}
                    >

                        {/* Invisible Placeholder to maintain grid layout bounds dynamically based on intrinsic ratio */}
                        <div style={{ padding: '16px', visibility: 'hidden', pointerEvents: 'none', width: '100%', maxWidth: '380px' }}>
                            <div style={{ width: '100%', aspectRatio: '9/16' }}></div>
                            <div style={{ height: '80px' }}></div> {/* Space for Dots */}
                        </div>

                        {mediaSource.map((media, idx) => {
                            const position = (idx - activeIndex + mediaSource.length) % mediaSource.length;
                            const isFront = position === 0;
                            const isRight = position === 1; // Next in queue

                            const scale = isFront ? 1 : 0.85;
                            const translateX = isFront ? 0 : isRight ? 120 : -120; // Spread them horizontally
                            const zIndex = isFront ? 30 : 20; // Both background cards sit underneath
                            const opacity = isFront ? 1 : 0.4; // Fade the background cards

                            return (
                                <div
                                    key={`card-${media.id}`}
                                    onClick={() => !isFront && handleDotClick(idx)}
                                    className="glass-card"
                                    style={{
                                        position: 'absolute',
                                        top: 0,
                                        width: '100%',
                                        maxWidth: '380px',
                                        padding: '16px',
                                        borderRadius: '32px',
                                        transform: `translateX(${translateX}px) scale(${scale})`,
                                        transformOrigin: 'center center',
                                        zIndex,
                                        opacity,
                                        transition: 'all 0.6s cubic-bezier(0.23, 1, 0.32, 1)',
                                        cursor: isFront ? 'default' : 'pointer',
                                    }}
                                >
                                    <div style={{
                                        width: '100%',
                                        aspectRatio: '9/16',
                                        borderRadius: '20px',
                                        overflow: 'hidden',
                                        position: 'relative',
                                        background: '#111',
                                        boxShadow: 'inset 0 0 0 1px rgba(255,255,255,0.1)'
                                    }}>
                                        {/* AFTER LAYER (Video + IG UI) */}
                                        <div style={{ position: 'absolute', top: 0, left: 0, width: '100%', height: '100%' }}>
                                            <video
                                                src={media.video}
                                                autoPlay
                                                muted
                                                loop
                                                playsInline
                                                poster={media.image}
                                                style={{
                                                    width: '100%',
                                                    height: '100%',
                                                    objectFit: 'cover'
                                                }}
                                            />

                                            {/* Overlay Gradient for Premium Feel */}
                                            <div style={{
                                                position: 'absolute',
                                                bottom: 0,
                                                left: 0,
                                                width: '100%',
                                                height: '40%',
                                                background: 'linear-gradient(to top, rgba(0,0,0,0.8), transparent)',
                                                pointerEvents: 'none',
                                                zIndex: 10
                                            }}></div>

                                            {/* Placeholder UI overlay to look like an IG Reel */}
                                            <div style={{
                                                position: 'absolute',
                                                bottom: '24px',
                                                left: '20px',
                                                right: '20px',
                                                display: 'flex',
                                                justifyContent: 'space-between',
                                                alignItems: 'flex-end',
                                                color: 'white',
                                                zIndex: 10,
                                                pointerEvents: 'none'
                                            }}>
                                                <div>
                                                    <div style={{ display: 'flex', alignItems: 'center', gap: '8px', marginBottom: '8px' }}>
                                                        <div style={{ width: '32px', height: '32px', borderRadius: '50%', background: 'white', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
                                                            <span style={{ fontSize: '14px' }}>🍕</span>
                                                        </div>
                                                        <span style={{ fontWeight: 600, fontSize: '0.95rem', textShadow: '0 2px 4px rgba(0,0,0,0.5)' }}>your_restaurant</span>
                                                    </div>
                                                    <p style={{ fontSize: '0.9rem', margin: 0, opacity: 0.9, textShadow: '0 2px 4px rgba(0,0,0,0.5)' }}>Fresh out the oven! 🔥</p>
                                                </div>
                                                <div style={{ display: 'flex', flexDirection: 'column', gap: '16px', alignItems: 'center' }}>
                                                    <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: '4px' }}>
                                                        <div style={{ fontSize: '24px', filter: 'drop-shadow(0 2px 4px rgba(0,0,0,0.5))' }}>🤍</div>
                                                        <span style={{ fontSize: '0.75rem', fontWeight: 600, textShadow: '0 2px 4px rgba(0,0,0,0.5)' }}>1.2k</span>
                                                    </div>
                                                    <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: '4px' }}>
                                                        <div style={{ fontSize: '22px', filter: 'drop-shadow(0 2px 4px rgba(0,0,0,0.5))' }}>💬</div>
                                                        <span style={{ fontSize: '0.75rem', fontWeight: 600, textShadow: '0 2px 4px rgba(0,0,0,0.5)' }}>48</span>
                                                    </div>
                                                    <div style={{ fontSize: '22px', filter: 'drop-shadow(0 2px 4px rgba(0,0,0,0.5))' }}>↗️</div>
                                                </div>
                                            </div>
                                        </div>

                                        {/* BEFORE LAYER (Image) */}
                                        <div style={{
                                            position: 'absolute',
                                            top: 0,
                                            left: 0,
                                            width: '100%',
                                            height: '100%',
                                            clipPath: `polygon(0 0, ${isFront ? sliderPos : 50}% 0, ${isFront ? sliderPos : 50}% 100%, 0 100%)`,
                                            pointerEvents: 'none',
                                            zIndex: 20
                                        }}>
                                            <img
                                                src={media.image}
                                                alt="Before"
                                                style={{
                                                    width: '100%',
                                                    height: '100%',
                                                    objectFit: 'cover'
                                                }}
                                            />
                                        </div>

                                        {/* SLIDER INFRASTRUCTURE - Only visible and active on front card */}
                                        <div style={{
                                            position: 'absolute',
                                            top: 0,
                                            bottom: 0,
                                            left: `${isFront ? sliderPos : 50}%`,
                                            width: '2px',
                                            background: 'white',
                                            transform: 'translateX(-50%)',
                                            pointerEvents: 'none',
                                            boxShadow: '0 0 10px rgba(0,0,0,0.5)',
                                            display: 'flex',
                                            alignItems: 'center',
                                            justifyContent: 'center',
                                            zIndex: 30,
                                            opacity: isFront ? 1 : 0,
                                            transition: 'opacity 0.3s'
                                        }}>
                                            <div style={{
                                                width: '36px',
                                                height: '36px',
                                                borderRadius: '50%',
                                                background: 'white',
                                                display: 'flex',
                                                alignItems: 'center',
                                                justifyContent: 'center',
                                                boxShadow: '0 2px 8px rgba(0,0,0,0.3)',
                                                color: '#333'
                                            }}>
                                                <div style={{ display: 'flex', gap: '2px' }}>
                                                    <span style={{ fontSize: '10px', lineHeight: 1 }}>◀</span>
                                                    <span style={{ fontSize: '10px', lineHeight: 1 }}>▶</span>
                                                </div>
                                            </div>
                                        </div>

                                        {/* Slider Input is only responsive if it's the front card. */}
                                        {isFront && (
                                            <input
                                                type="range"
                                                min="0"
                                                max="100"
                                                value={sliderPos}
                                                onChange={(e) => setSliderPos(Number(e.target.value))}
                                                style={{
                                                    position: 'absolute',
                                                    top: 0,
                                                    left: 0,
                                                    width: '100%',
                                                    height: '100%',
                                                    opacity: 0,
                                                    cursor: 'ew-resize',
                                                    margin: 0,
                                                    zIndex: 40
                                                }}
                                            />
                                        )}

                                        {/* LABELS */}
                                        <div style={{
                                            position: 'absolute',
                                            top: '16px',
                                            left: '16px',
                                            background: 'rgba(0,0,0,0.6)',
                                            backdropFilter: 'blur(4px)',
                                            color: 'white',
                                            padding: '6px 14px',
                                            borderRadius: '99px',
                                            fontSize: '0.75rem',
                                            fontWeight: 600,
                                            pointerEvents: 'none',
                                            opacity: isFront && sliderPos > 20 ? 1 : 0,
                                            transition: 'opacity 0.2s',
                                            textTransform: 'uppercase',
                                            letterSpacing: '0.05em',
                                            zIndex: 30
                                        }}>Photo Before</div>

                                        <div style={{
                                            position: 'absolute',
                                            top: '16px',
                                            right: '16px',
                                            background: 'rgba(0,0,0,0.6)',
                                            backdropFilter: 'blur(4px)',
                                            color: 'white',
                                            padding: '6px 14px',
                                            borderRadius: '99px',
                                            fontSize: '0.75rem',
                                            fontWeight: 600,
                                            pointerEvents: 'none',
                                            opacity: isFront && sliderPos < 80 ? 1 : 0,
                                            transition: 'opacity 0.2s',
                                            textTransform: 'uppercase',
                                            letterSpacing: '0.05em',
                                            zIndex: 30
                                        }}>Reel After</div>
                                    </div>
                                </div>
                            );
                        })}

                        {/* DOT PAGINATION */}
                        <div style={{
                            position: 'absolute',
                            bottom: 0,
                            display: 'flex',
                            justifyContent: 'center',
                            gap: '12px',
                            padding: '12px 24px',
                            background: 'rgba(255, 255, 255, 0.05)',
                            backdropFilter: 'blur(12px)',
                            border: '1px solid var(--glass-border)',
                            borderRadius: '100px',
                            zIndex: 50
                        }}>
                            {mediaSource.map((_, idx) => (
                                <button
                                    key={`dot-${idx}`}
                                    onClick={() => handleDotClick(idx)}
                                    style={{
                                        width: '10px',
                                        height: '10px',
                                        borderRadius: '50%',
                                        padding: 0,
                                        border: 'none',
                                        background: activeIndex === idx
                                            ? 'linear-gradient(135deg, #8B5CF6, #3B82F6)'
                                            : 'rgba(150, 150, 150, 0.4)',
                                        boxShadow: activeIndex === idx
                                            ? '0 0 10px rgba(139, 92, 246, 0.6)'
                                            : 'none',
                                        cursor: 'pointer',
                                        transition: 'all 0.3s ease',
                                        transform: activeIndex === idx ? 'scale(1.2)' : 'scale(1)'
                                    }}
                                    aria-label={`Go to slide ${idx + 1}`}
                                />
                            ))}
                        </div>

                    </div>
                </div>

                {/* From Scroll to Order — seamless story continuation */}
                <div style={{ marginTop: '64px' }}>
                    <div style={{ textAlign: 'center', marginBottom: '48px', maxWidth: '640px', margin: '0 auto 48px' }}>
                        <h3 style={{
                            fontSize: 'clamp(1.8rem, 3.5vw, 2.6rem)',
                            fontWeight: 700,
                            marginBottom: '16px',
                            lineHeight: 1.15
                        }}>
                            From scroll to order —{' '}
                            <span style={{
                                background: 'linear-gradient(to right, var(--primary-gradient-start), var(--primary-gradient-end))',
                                WebkitBackgroundClip: 'text',
                                WebkitTextFillColor: 'transparent'
                            }}>
                                in three taps.
                            </span>
                        </h3>
                        <p className="text-muted" style={{ fontSize: '1.1rem', lineHeight: 1.7, margin: 0 }}>
                            Your reel grabs attention. A customer replies right inside Instagram or Facebook. Settro turns that reply into a real order — no app downloads, no phone tag.
                        </p>
                    </div>

                    <div style={{
                        display: 'grid',
                        gridTemplateColumns: 'repeat(auto-fit, minmax(240px, 1fr))',
                        gap: '24px',
                        position: 'relative'
                    }}>
                        {/* Connecting gradient line — desktop only */}
                        <div className="hidden-mobile" style={{
                            position: 'absolute',
                            top: '24px',
                            left: '0',
                            width: '100%',
                            height: '2px',
                            background: 'linear-gradient(to right, var(--step-1), var(--step-2), var(--step-4))',
                            opacity: 0.3,
                            zIndex: 0
                        }}></div>

                        {[
                            {
                                num: '01',
                                title: 'Post a reel',
                                desc: 'Share a dish, special, or promo reel right from your Settro dashboard.',
                                color: 'var(--step-1)'
                            },
                            {
                                num: '02',
                                title: 'Customer replies in-app',
                                desc: 'They DM you on Instagram or Facebook — no extra links, no friction.',
                                color: 'var(--step-2)'
                            },
                            {
                                num: '03',
                                title: 'Order confirmed',
                                desc: 'Settro guides the conversation to a complete, structured order automatically.',
                                color: 'var(--step-4)'
                            }
                        ].map((step) => (
                            <div
                                key={step.num}
                                className="glass-card"
                                style={{ position: 'relative', zIndex: 1, padding: '32px 24px' }}
                            >
                                {/* Step circle */}
                                <div style={{
                                    width: '48px',
                                    height: '48px',
                                    borderRadius: '50%',
                                    background: `linear-gradient(135deg, ${step.color}, #000)`,
                                    border: `1px solid ${step.color}`,
                                    display: 'flex',
                                    alignItems: 'center',
                                    justifyContent: 'center',
                                    fontWeight: 700,
                                    color: '#ffffff',
                                    fontSize: '0.9rem',
                                    marginBottom: '20px',
                                    boxShadow: `0 0 20px ${step.color}40`
                                }}>
                                    {step.num}
                                </div>

                                <h4 style={{ fontSize: '1.2rem', fontWeight: 650, marginBottom: '8px' }}>
                                    {step.title}
                                </h4>
                                <p className="text-muted" style={{ fontSize: '0.95rem', lineHeight: 1.65, margin: 0 }}>
                                    {step.desc}
                                </p>
                            </div>
                        ))}
                    </div>

                    {/* CTA link to full How It Works */}
                    <div style={{ textAlign: 'center', marginTop: '32px' }}>
                        <a
                            href="#how-it-works"
                            style={{
                                display: 'inline-flex',
                                alignItems: 'center',
                                gap: '8px',
                                fontSize: '1.05rem',
                                fontWeight: 600,
                                color: 'var(--primary-color)',
                                textDecoration: 'none',
                                transition: 'opacity 0.2s ease'
                            }}
                            onMouseEnter={(e) => (e.currentTarget.style.opacity = '0.75')}
                            onMouseLeave={(e) => (e.currentTarget.style.opacity = '1')}
                        >
                            See how DM ordering works <span style={{ fontSize: '1.2rem' }}>→</span>
                        </a>
                    </div>
                </div>
            </div>
        </section>
    );
});

PromoReelsSpotlight.displayName = 'PromoReelsSpotlight';

export default PromoReelsSpotlight;
