import { useEffect, useState, useRef } from 'react';
import { Link } from 'react-router-dom';

export default function RevenueLossCounter() {
    const [count, setCount] = useState(0);
    const [isVisible, setIsVisible] = useState(false);
    const sectionRef = useRef<HTMLElement>(null);
    const targetAmount = 27000;

    useEffect(() => {
        const observer = new IntersectionObserver(
            ([entry]) => {
                if (entry.isIntersecting) {
                    setIsVisible(true);
                }
            },
            { threshold: 0.3 }
        );

        if (sectionRef.current) {
            observer.observe(sectionRef.current);
        }

        return () => observer.disconnect();
    }, []);

    useEffect(() => {
        if (!isVisible) return;

        let start = 0;
        const duration = 2000; // 2 seconds
        const increment = targetAmount / (duration / 16); // 60fps

        const timer = setInterval(() => {
            start += increment;
            if (start >= targetAmount) {
                setCount(targetAmount);
                clearInterval(timer);
            } else {
                setCount(Math.floor(start));
            }
        }, 16);

        return () => clearInterval(timer);
    }, [isVisible]);

    return (
        <section ref={sectionRef} style={{ padding: '80px 0', position: 'relative' }}>
            <div className="container">
                <div style={{ textAlign: 'center', marginBottom: '60px' }}>
                    <h2 className="animate-slide-up" style={{
                        fontSize: 'clamp(2rem, 4vw, 3.5rem)',
                        fontWeight: 800,
                        marginBottom: '24px',
                        color: 'var(--text-color)'
                    }}>
                        You're In the Kitchen. The Phone Rings.<br />
                        <span style={{ color: 'var(--text-muted)' }}>Nobody Picks Up.</span>
                    </h2>
                    <p className="animate-slide-up delay-100" style={{ fontSize: '1.25rem', color: 'var(--text-muted)' }}>
                        That customer doesn't leave a voicemail. They Google the restaurant down the street.
                    </p>
                </div>

                <div className="glass-card animate-slide-up delay-200" style={{
                    maxWidth: '800px',
                    margin: '0 auto',
                    padding: '60px 40px',
                    textAlign: 'center',
                    background: 'linear-gradient(180deg, var(--glass-bg) 0%, var(--glass-bg-end) 100%)',
                    border: '1px solid var(--section-border)'
                }}>
                    <div style={{ fontSize: '0.875rem', fontWeight: 600, color: 'var(--error-color)', marginBottom: '16px', letterSpacing: '0.1em' }}>
                        YOU'RE LOSING
                    </div>
                    <div style={{
                        fontSize: 'clamp(3rem, 6vw, 5rem)',
                        fontWeight: 800,
                        color: 'var(--text-color)',
                        marginBottom: '16px',
                        lineHeight: 1
                    }}>
                        ${new Intl.NumberFormat('en-US').format(count)}/yr
                    </div>
                    <p style={{ color: 'var(--text-muted)', marginBottom: '40px' }}>
                        That's 3 missed calls a day at just $25 each—gone forever
                    </p>

                    <Link to="/calculator" className="btn btn-primary">
                        Calculate Your Restaurant's Loss
                    </Link>
                </div>
            </div>
        </section>
    );
}
