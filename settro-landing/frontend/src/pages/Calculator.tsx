import { useState, useEffect } from 'react';
import AppAttributionLink from '../components/AppAttributionLink';
import Navbar from '../components/Navbar';
import Footer from '../components/Footer';
import QuestionClusterSection from '../components/QuestionClusterSection';
import { PHONE_SMS_QUESTION_KEYS } from '../content/questionClusters';
import SeoHead from '../seo/SeoHead';
import { ROUTE_SEO } from '../seo/routeSeo';

export default function Calculator() {

    const [callsPerWeek, setCallsPerWeek] = useState(100);
    const [avgOrderValue, setAvgOrderValue] = useState(35);
    const [missedCallRate, setMissedCallRate] = useState(40);

    // Advanced Mode State
    const [isAdvancedMode, setIsAdvancedMode] = useState(false);
    const [dailyRates, setDailyRates] = useState<{ [key: string]: number }>({
        Mon: 10, Tue: 10, Wed: 15, Thu: 20, Fri: 30, Sat: 30, Sun: 15
    });

    const [monthlyLoss, setMonthlyLoss] = useState(0);
    const [annualLoss, setAnnualLoss] = useState(0);
    const [missedCallsCount, setMissedCallsCount] = useState(0);

    useEffect(() => {
        let weeklyMissedCalls = 0;

        if (isAdvancedMode) {
            // In advanced mode, we assume calls are distributed evenly across the week for simplicity,
            // or we could allow setting calls per day too. For now, let's assume even distribution.
            const dailyCalls = callsPerWeek / 7;
            Object.values(dailyRates).forEach(rate => {
                weeklyMissedCalls += dailyCalls * (rate / 100);
            });
        } else {
            weeklyMissedCalls = callsPerWeek * (missedCallRate / 100);
        }

        const monthlyCalls = weeklyMissedCalls * 4.33;
        const monthly = monthlyCalls * avgOrderValue;
        const annual = monthly * 12;

        setMissedCallsCount(Math.round(monthlyCalls));
        setMonthlyLoss(Math.round(monthly));
        setAnnualLoss(Math.round(annual));
    }, [callsPerWeek, avgOrderValue, missedCallRate, isAdvancedMode, dailyRates]);

    const formatCurrency = (val: number) => {
        return new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD', maximumFractionDigits: 0 }).format(val);
    };

    return (
        <div style={{ backgroundColor: 'var(--bg-color)', minHeight: '100vh', color: 'var(--text-color)' }}>
            <SeoHead config={ROUTE_SEO.calculator} />
            <Navbar />

            <main style={{ paddingTop: '120px', paddingBottom: '80px' }}>
                <div className="container">
                    <div style={{ textAlign: 'center', marginBottom: '60px' }}>
                        <h1 className="animate-slide-up" style={{
                            fontSize: 'clamp(2.5rem, 5vw, 4rem)',
                            fontWeight: 800,
                            marginBottom: '24px',
                            background: 'linear-gradient(180deg, var(--heading-gradient-start) 0%, var(--heading-gradient-end) 100%)',
                            WebkitBackgroundClip: 'text',
                            WebkitTextFillColor: 'transparent'
                        }}>
                            Revenue Loss Calculator
                        </h1>
                        <p className="animate-slide-up delay-100 text-muted" style={{ fontSize: '1.25rem', maxWidth: '600px', margin: '0 auto' }}>
                            See exactly how much revenue you're losing to missed calls every single day.
                        </p>
                        <p style={{ fontSize: '0.95rem', color: 'var(--text-muted)', maxWidth: '700px', margin: '20px auto 0', lineHeight: 1.7 }}>
                            Quick answer: if your restaurant misses even 25% of calls, those missed-call conversions can quickly translate into thousands of dollars in lost monthly POS revenue.
                        </p>
                    </div>

                    <div className="glass-card animate-slide-up delay-200" style={{ maxWidth: '1000px', margin: '0 auto', padding: '40px' }}>
                        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(300px, 1fr))', gap: '60px', marginBottom: '60px' }}>

                            {/* Inputs */}
                            <div>
                                <h3 style={{ fontSize: '1.5rem', marginBottom: '32px' }}>Input Your Numbers</h3>



                                {/* Calls Per Week */}
                                <div style={{ marginBottom: '32px' }}>
                                    <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: '12px' }}>
                                        <label style={{ fontWeight: 500 }}>Calls Per Week</label>
                                        <span style={{ color: 'var(--primary-color)', fontWeight: 700 }}>{callsPerWeek}</span>
                                    </div>
                                    <input
                                        type="range"
                                        min="20"
                                        max="500"
                                        value={callsPerWeek}
                                        onChange={(e) => setCallsPerWeek(Number(e.target.value))}
                                        style={{ width: '100%', accentColor: 'var(--primary-color)' }}
                                    />
                                </div>

                                {/* Average Order Value */}
                                <div style={{ marginBottom: '32px' }}>
                                    <label style={{ display: 'block', marginBottom: '12px', fontWeight: 500 }}>Average Order Value</label>
                                    <div style={{ position: 'relative' }}>
                                        <span style={{ position: 'absolute', left: '16px', top: '50%', transform: 'translateY(-50%)', color: 'var(--text-muted)' }}>$</span>
                                        <input
                                            type="number"
                                            value={avgOrderValue}
                                            onChange={(e) => setAvgOrderValue(Number(e.target.value))}
                                            style={{
                                                width: '100%',
                                                padding: '12px 16px 12px 32px',
                                                background: 'var(--input-bg)',
                                                border: '1px solid var(--input-border)',
                                                borderRadius: '12px',
                                                color: 'var(--text-color)',
                                                fontSize: '1rem',
                                                outline: 'none'
                                            }}
                                        />
                                    </div>
                                </div>

                                {/* Missed Call Rate Section */}
                                <div style={{ marginBottom: '32px' }}>
                                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '24px' }}>
                                        <label style={{ fontWeight: 500 }}>Missed Call Rate</label>

                                        {/* Advanced Mode Toggle */}
                                        <div
                                            onClick={() => setIsAdvancedMode(!isAdvancedMode)}
                                            style={{
                                                display: 'flex',
                                                alignItems: 'center',
                                                gap: '12px',
                                                cursor: 'pointer',
                                                background: 'var(--input-bg)',
                                                padding: '8px 16px',
                                                borderRadius: '20px',
                                                border: '1px solid var(--input-border)'
                                            }}
                                        >
                                            <span style={{ fontSize: '0.875rem', color: isAdvancedMode ? 'var(--text-muted)' : 'var(--text-color)' }}>Simple</span>
                                            <div style={{
                                                width: '40px',
                                                height: '20px',
                                                background: isAdvancedMode ? 'var(--primary-color)' : 'var(--input-border)',
                                                borderRadius: '10px',
                                                position: 'relative',
                                                transition: 'background 0.3s ease'
                                            }}>
                                                <div style={{
                                                    width: '16px',
                                                    height: '16px',
                                                    background: 'var(--text-color)',
                                                    borderRadius: '50%',
                                                    position: 'absolute',
                                                    top: '2px',
                                                    left: isAdvancedMode ? '22px' : '2px',
                                                    transition: 'left 0.3s ease'
                                                }}></div>
                                            </div>
                                            <span style={{ fontSize: '0.875rem', color: isAdvancedMode ? 'var(--text-color)' : 'var(--text-muted)' }}>Advanced</span>
                                        </div>
                                    </div>

                                    {!isAdvancedMode ? (
                                        // Simple Mode
                                        <div>
                                            <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: '12px' }}>
                                                <span style={{ fontSize: '0.9rem', color: 'var(--text-muted)' }}>Average Rate</span>
                                                <span style={{ color: 'var(--secondary-color)', fontWeight: 700 }}>{missedCallRate}%</span>
                                            </div>
                                            <input
                                                type="range"
                                                min="10"
                                                max="70"
                                                value={missedCallRate}
                                                onChange={(e) => setMissedCallRate(Number(e.target.value))}
                                                style={{ width: '100%', accentColor: 'var(--secondary-color)' }}
                                            />
                                            <p style={{ fontSize: '0.8rem', color: 'var(--text-muted)', marginTop: '8px' }}>
                                                Industry benchmarks often report missed-call rates between 23% and 31% during peak periods.
                                            </p>
                                        </div>
                                    ) : (
                                        // Advanced Mode
                                        <div style={{ display: 'grid', gap: '16px' }}>
                                            {Object.entries(dailyRates).map(([day, rate]) => (
                                                <div key={day} style={{ display: 'grid', gridTemplateColumns: '40px 1fr 40px', gap: '12px', alignItems: 'center' }}>
                                                    <span style={{ fontSize: '0.875rem', color: 'var(--text-muted)' }}>{day}</span>
                                                    <input
                                                        type="range"
                                                        min="0"
                                                        max="100"
                                                        value={rate}
                                                        onChange={(e) => setDailyRates(prev => ({ ...prev, [day]: Number(e.target.value) }))}
                                                        style={{ width: '100%', accentColor: 'var(--secondary-color)', height: '4px' }}
                                                    />
                                                    <span style={{ fontSize: '0.875rem', fontWeight: 600, textAlign: 'right' }}>{rate}%</span>
                                                </div>
                                            ))}
                                        </div>
                                    )}
                                </div>
                            </div>

                            {/* Outputs */}
                            <div style={{ display: 'flex', flexDirection: 'column', gap: '24px' }}>
                                {/* Monthly Card */}
                                <div style={{
                                    background: 'linear-gradient(135deg, rgba(var(--error-color-rgb, 239, 68, 68), 0.1), rgba(var(--error-color-rgb, 239, 68, 68), 0.05))',
                                    border: '1px solid rgba(var(--error-color-rgb, 239, 68, 68), 0.2)',
                                    borderRadius: '24px',
                                    padding: '32px',
                                    textAlign: 'center'
                                }}>
                                    <div style={{ fontSize: '0.875rem', fontWeight: 600, color: 'var(--error-color)', marginBottom: '8px', letterSpacing: '0.05em' }}>REVENUE WALKING OUT THE DOOR</div>
                                    <div style={{ fontSize: '3rem', fontWeight: 800, color: 'var(--text-color)', marginBottom: '8px' }}>{formatCurrency(monthlyLoss)}/mo</div>
                                    <div style={{ fontSize: '0.9rem', color: 'var(--text-muted)' }}>
                                        Based on {missedCallsCount} missed calls per month
                                    </div>
                                </div>

                                {/* Annual Card */}
                                <div style={{
                                    background: 'var(--glass-bg)',
                                    border: '1px solid var(--badge-border)',
                                    borderRadius: '24px',
                                    padding: '32px',
                                    textAlign: 'center'
                                }}>
                                    <div style={{ fontSize: '0.875rem', fontWeight: 600, color: 'var(--text-muted)', marginBottom: '8px', letterSpacing: '0.05em' }}>ANNUAL REVENUE LOSS</div>
                                    <div style={{ fontSize: '2.5rem', fontWeight: 800, color: 'var(--text-color)', marginBottom: '8px' }}>{formatCurrency(annualLoss)}</div>
                                    <div style={{ fontSize: '0.9rem', color: 'var(--text-muted)' }}>
                                        That's revenue walking out the door every year
                                    </div>
                                </div>

                            </div>
                        </div>

                        {/* CTA Card */}
                        <div style={{
                            background: 'linear-gradient(135deg, var(--pricing-glow), rgba(var(--secondary-color-rgb, 139, 92, 246), 0.1))',
                            border: '1px solid rgba(var(--primary-color-rgb, 59, 130, 246), 0.2)',
                            borderRadius: '24px',
                            padding: '32px',
                            textAlign: 'center',
                            display: 'flex',
                            flexDirection: 'column',
                            justifyContent: 'center',
                            alignItems: 'center'
                        }}>
                            <h3 style={{ fontSize: '1.5rem', fontWeight: 700, marginBottom: '12px' }}>Stop The Bleeding</h3>
                            <p style={{ color: 'var(--text-muted)', marginBottom: '24px' }}>
                                This model is specific to missed-call leakage. Settro also supports DM ordering and promo-reel workflows, but those demand sources are not included in this calculator.
                            </p>
                            <AppAttributionLink className="btn btn-primary" style={{ width: '100%', maxWidth: '400px', marginBottom: '16px' }} targetHref="https://app.settro.net/demo-request?interest=roi_report">
                                Get Your Custom ROI Report
                            </AppAttributionLink>
                            <div style={{ fontSize: '0.8rem', color: 'var(--text-muted)' }}>
                                Free consultation · No commitment · Quick setup
                            </div>
                        </div>

                        <section style={{ marginTop: '28px', borderTop: '1px solid var(--badge-border)', paddingTop: '24px' }}>
                            <h2 style={{ fontSize: '1.1rem', marginBottom: '12px' }}>Methodology and Sources</h2>
                            <p style={{ color: 'var(--text-muted)', marginBottom: '12px', lineHeight: 1.7 }}>
                                This model uses a direct conversion-rate approach: missed calls per week x missed-call rate x average order value x 4.33 weeks per month.
                                It estimates direct phone-order leakage only and does not attempt to estimate incremental demand from promo reels, DM ordering, or re-engagement campaigns.
                            </p>
                            <p style={{ color: 'var(--text-muted)', marginBottom: '12px', lineHeight: 1.7, fontStyle: 'italic' }}>
                                "The fundamentals of the restaurant industry are strong, and operators are optimistic about the year ahead."
                                {' '}<a href="https://www.restaurant.org/research-and-media/media/press-releases/restaurant-industry-poised-for-growth-in-2025-industry-expected-to-employ-15-9-million-people-and-r/" target="_blank" rel="noopener noreferrer" style={{ color: 'inherit' }}>
                                    - Michelle Korsmo, National Restaurant Association
                                </a>
                            </p>
                            <table style={{ width: '100%', borderCollapse: 'collapse', marginBottom: '14px', border: '1px solid var(--badge-border)' }}>
                                <thead>
                                    <tr style={{ background: 'var(--input-bg)' }}>
                                        <th style={{ textAlign: 'left', padding: '10px', borderBottom: '1px solid var(--badge-border)' }}>Operational Signal</th>
                                        <th style={{ textAlign: 'left', padding: '10px', borderBottom: '1px solid var(--badge-border)' }}>Revenue Impact</th>
                                    </tr>
                                </thead>
                                <tbody>
                                    <tr>
                                        <td style={{ padding: '10px', borderBottom: '1px solid var(--badge-border)' }}>Missed calls during peak windows</td>
                                        <td style={{ padding: '10px', borderBottom: '1px solid var(--badge-border)' }}>Direct conversion leakage</td>
                                    </tr>
                                    <tr>
                                        <td style={{ padding: '10px', borderBottom: '1px solid var(--badge-border)' }}>Immediate text-back + AI order flow</td>
                                        <td style={{ padding: '10px', borderBottom: '1px solid var(--badge-border)' }}>Recovered same-session intent</td>
                                    </tr>
                                    <tr>
                                        <td style={{ padding: '10px' }}>POS-synced structured order data</td>
                                        <td style={{ padding: '10px' }}>Lower manual error and higher repeatability</td>
                                    </tr>
                                </tbody>
                            </table>
                            <ul style={{ color: 'var(--text-muted)', paddingLeft: '22px', lineHeight: 1.8, display: 'grid', gap: '4px' }}>
                                <li>
                                    <a href="https://restaurant.org/research-and-media/research/restaurant-economic-insights/" target="_blank" rel="noopener noreferrer" style={{ color: 'inherit' }}>
                                        National Restaurant Association: off-premises and phone ordering remain core revenue drivers for many restaurants.
                                    </a>
                                </li>
                                <li>
                                    <a href="https://hai.stanford.edu/ai-index/2025-ai-index-report" target="_blank" rel="noopener noreferrer" style={{ color: 'inherit' }}>
                                        Stanford HAI AI Index: background on business AI adoption and deployment metrics across sectors.
                                    </a>
                                </li>
                                <li style={{ opacity: 0.8, fontSize: '0.92em' }}>
                                    <a href="https://arxiv.org/abs/2311.09735" target="_blank" rel="noopener noreferrer" style={{ color: 'inherit' }}>
                                        GEO background research (Princeton, KDD 2024): source-level optimization and citation visibility.
                                    </a>
                                </li>
                            </ul>
                        </section>

                        <section style={{ marginTop: '28px', borderTop: '1px solid var(--badge-border)', paddingTop: '24px' }}>
                            <h2 style={{ fontSize: '1.1rem', marginBottom: '12px' }}>What this calculator does not include</h2>
                            <p style={{ color: 'var(--text-muted)', marginBottom: '16px', lineHeight: 1.7 }}>
                                This calculator does not model demand generated by social content, Instagram or Facebook DM ordering, or re-engagement campaigns. Those are separate workflows on Settro and should be evaluated independently.
                            </p>
                            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))', gap: '16px' }}>
                                <a href="/ai-video-generator-for-restaurants" style={{ textDecoration: 'none', color: 'inherit', border: '1px solid var(--badge-border)', borderRadius: '18px', padding: '18px', background: 'var(--section-bg)' }}>
                                    <div style={{ fontWeight: 700, marginBottom: '8px' }}>AI video generator for restaurants</div>
                                    <div className="text-muted">See how Settro uses promo reels to create social demand.</div>
                                </a>
                                <a href="/social-media-ordering-for-restaurants" style={{ textDecoration: 'none', color: 'inherit', border: '1px solid var(--badge-border)', borderRadius: '18px', padding: '18px', background: 'var(--section-bg)' }}>
                                    <div style={{ fontWeight: 700, marginBottom: '8px' }}>Social media ordering for restaurants</div>
                                    <div className="text-muted">See how Instagram and Facebook conversations can move into direct orders.</div>
                                </a>
                            </div>
                        </section>

                        <div style={{ marginTop: '28px' }}>
                            <QuestionClusterSection
                                questionKeys={PHONE_SMS_QUESTION_KEYS}
                                intro="The calculator owns the estimate. These pages own the owner questions around rush-hour loss, text-back fit, callbacks, and phone-order measurement."
                            />
                        </div>

                    </div>
                </div>
            </main>

            <Footer />
        </div>
    );
}
