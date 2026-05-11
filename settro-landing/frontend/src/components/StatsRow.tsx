import { useEffect, useState, useRef } from 'react';

interface StatItemProps {
    value: string;
    label: string;
    subtext: string;
    delay: number;
}

function StatItem({ value, label, subtext, delay }: StatItemProps) {
    const [isVisible, setIsVisible] = useState(false);
    const ref = useRef<HTMLDivElement>(null);

    useEffect(() => {
        const observer = new IntersectionObserver(
            ([entry]) => {
                if (entry.isIntersecting) {
                    setIsVisible(true);
                }
            },
            { threshold: 0.5 }
        );

        if (ref.current) {
            observer.observe(ref.current);
        }

        return () => observer.disconnect();
    }, []);

    return (
        <div ref={ref} style={{
            textAlign: 'center',
            opacity: isVisible ? 1 : 0,
            transform: isVisible ? 'translateY(0)' : 'translateY(20px)',
            transition: `all 0.6s cubic-bezier(0.2, 0.8, 0.2, 1) ${delay}s`
        }}>
            <div style={{
                fontSize: '3.5rem',
                fontWeight: 800,
                color: 'var(--text-color)',
                marginBottom: '8px',
                lineHeight: 1
            }}>
                {value}
            </div>
            <div style={{
                fontSize: '0.875rem',
                fontWeight: 700,
                color: 'var(--primary-color)',
                textTransform: 'uppercase',
                letterSpacing: '0.1em',
                marginBottom: '8px'
            }}>
                {label}
            </div>
            <div style={{ fontSize: '0.9rem', color: 'var(--text-muted)' }}>
                {subtext}
            </div>
        </div>
    );
}

export default function StatsRow() {
    const stats = [
        { value: "Fast", label: "Automated Response", subtext: "Settro texts back quickly when calls are missed" },
        { value: "Peak", label: "Rush-Hour Volume", subtext: "Built for high order traffic during service rushes" },
        { value: "3", label: "Channels", subtext: "Texts, Instagram DMs, and Facebook Messenger" }
    ];

    return (
        <section style={{ padding: '80px 0', borderTop: '1px solid var(--section-border)', borderBottom: '1px solid var(--section-border)' }}>
            <div className="container">
                <div style={{ textAlign: 'center', marginBottom: '60px' }}>
                    <h2 style={{
                        fontSize: 'clamp(2rem, 4vw, 3rem)',
                        fontWeight: 800,
                        marginBottom: '16px',
                        color: 'var(--text-color)'
                    }}>
                        Built for the speed of service
                    </h2>
                    <p style={{ fontSize: '1.125rem', color: 'var(--text-muted)' }}>
                        Settro is built to respond quickly, even during service rushes.
                    </p>
                </div>
                <div style={{
                    display: 'grid',
                    gridTemplateColumns: 'repeat(auto-fit, minmax(200px, 1fr))',
                    gap: '40px'
                }}>
                    {stats.map((stat, index) => (
                        <StatItem
                            key={index}
                            {...stat}
                            delay={index * 0.1}
                        />
                    ))}
                </div>
            </div>
        </section>
    );
}
