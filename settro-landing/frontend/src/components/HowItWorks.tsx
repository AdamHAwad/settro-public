
export default function HowItWorks() {
    const steps = [
        {
            num: '01',
            title: 'Missed Call → Text Recovery',
            desc: 'Customer calls during service. You miss it. Settro can text back quickly so the guest can keep moving instead of dropping into voicemail or a callback queue.',
            color: 'var(--primary-color)'
        },
        {
            num: '02',
            title: 'Reel → DM Interest',
            desc: 'A restaurant posts a promo reel to Instagram or Facebook. A guest replies in the same social ecosystem instead of hunting for a separate order path first.',
            color: 'var(--secondary-color)'
        },
        {
            num: '03',
            title: 'AI Handles the Conversation',
            desc: 'Whether the order starts by SMS or DM, Settro handles menu items, modifiers, and questions in plain language so the guest can keep moving toward a usable order.',
            color: 'var(--step-3)'
        },
        {
            num: '04',
            title: 'Confirmed Order → POS',
            desc: 'The guest confirms the order, payment follows your workflow, and the order lands in the POS without forcing staff to juggle separate channels manually.',
            color: 'var(--accent-color)'
        }
    ];

    return (
        <section id="how-it-works" style={{ padding: '100px 0', position: 'relative' }}>
            <div className="container">
                <div className="text-center" style={{ marginBottom: '80px' }}>
                    <h2 style={{ fontSize: '2.5rem', fontWeight: 700, marginBottom: '16px' }}>
                        Two funnels. One ordering system.<br />
                        <span style={{ color: 'var(--secondary-color)' }}>Here's how it works.</span>
                    </h2>
                    <p className="text-muted" style={{ fontSize: '1.125rem' }}>
                        Phone and social demand can start in different places, but both should end in the same clean restaurant workflow.
                    </p>
                </div>

                <div style={{
                    display: 'grid',
                    gridTemplateColumns: 'repeat(auto-fit, minmax(250px, 1fr))',
                    gap: '32px',
                    position: 'relative'
                }}>
                    {/* Connecting Line (Desktop only) */}
                    <div className="hidden-mobile" style={{
                        position: 'absolute',
                        top: '24px',
                        left: '0',
                        width: '100%',
                        height: '2px',
                        background: 'linear-gradient(to right, var(--primary-color), var(--secondary-color), var(--step-3), var(--accent-color))',
                        opacity: 0.3,
                        zIndex: 0
                    }}></div>

                    {steps.map((step, index) => (
                        <div key={index} className="glass-card" style={{ position: 'relative', zIndex: 1, padding: '32px 24px' }}>
                            {/* Step Number */}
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
                                marginBottom: '24px',
                                boxShadow: `0 0 20px ${step.color}40`
                            }}>
                                {step.num}
                            </div>

                            <h3 style={{ fontSize: '1.25rem', fontWeight: 600, marginBottom: '12px' }}>
                                {step.title}
                            </h3>
                            <p className="text-muted" style={{ fontSize: '0.95rem', lineHeight: 1.6 }}>
                                {step.desc}
                            </p>
                        </div>
                    ))}
                </div>
            </div>
        </section>
    );
}
