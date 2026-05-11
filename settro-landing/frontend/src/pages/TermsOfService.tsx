import { useEffect } from 'react';
import { Link } from 'react-router-dom';
import SeoHead from '../seo/SeoHead';
import { ROUTE_SEO } from '../seo/routeSeo';

export default function TermsOfService() {
    useEffect(() => {
        window.scrollTo(0, 0);
    }, []);

    return (
        <div style={{
            minHeight: '100vh',
            padding: '120px 24px 64px',
            background: 'var(--bg-color)',
            position: 'relative',
            overflow: 'hidden'
        }}>
            <SeoHead config={ROUTE_SEO.terms} />
            {/* Background Glows */}
            <div className="bg-glow glow-purple" style={{ top: '-20%', right: '-10%', opacity: 0.15 }}></div>
            <div className="bg-glow glow-blue" style={{ bottom: '-20%', left: '-10%', opacity: 0.15 }}></div>

            <div className="container" style={{ maxWidth: '900px', position: 'relative', zIndex: 1 }}>
                <Link to="/" style={{
                    display: 'inline-flex',
                    alignItems: 'center',
                    gap: '8px',
                    color: 'var(--primary-color)',
                    textDecoration: 'none',
                    marginBottom: '48px',
                    fontWeight: 500,
                    fontSize: '0.95rem'
                }}>
                    <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                        <path d="M19 12H5M12 19l-7-7 7-7" />
                    </svg>
                    Back to Home
                </Link>

                <div className="glass-card" style={{ padding: '64px 48px' }}>
                    <h1 style={{ fontSize: '3rem', marginBottom: '16px', background: 'linear-gradient(180deg, var(--heading-gradient-start), var(--heading-gradient-end))', WebkitBackgroundClip: 'text', WebkitTextFillColor: 'transparent' }}>Terms of Service</h1>
                    <p className="text-muted" style={{ marginBottom: '48px' }}>Last Updated: February 26, 2026</p>

                    {/* TL;DR Summary Box */}
                    <div style={{
                        background: 'var(--pricing-glow)',
                        border: '1px solid rgba(var(--primary-color-rgb, 59, 130, 246), 0.2)',
                        borderRadius: '16px',
                        padding: '32px',
                        marginBottom: '48px'
                    }}>
                        <h2 style={{ fontSize: '1.25rem', color: 'var(--primary-color)', marginBottom: '16px' }}>TL;DR Summary</h2>
                        <ul style={{ listStyle: 'none', padding: 0, display: 'flex', flexDirection: 'column', gap: '12px', color: 'var(--text-muted)' }}>
                            <li>• <strong>Service:</strong> Settro provides text-to-order AI for restaurants via SMS, Facebook Messenger, and Instagram Direct Messages.</li>
                            <li>• <strong>Price:</strong> Standard monthly plans start at $29/month, with Growth at $59/month and Scale at $89/month. Enterprise pricing is available for custom needs.</li>
                            <li>• <strong>Your Responsibilities:</strong> Provide accurate business information for A2P 10DLC registration, manage customer consent properly (opt-ins/opt-outs), keep menu info accurate, no spam or restricted content.</li>
                            <li>• <strong>Messaging Limits:</strong> We don't control carrier deliverability or speed. Some messages may fail—we'll alert you but can't guarantee 100% delivery.</li>
                            <li>• <strong>Data & Privacy:</strong> See our Privacy Policy. Data Processing Agreement available on request.</li>
                            <li>• <strong>Support:</strong> Email and chat support. No uptime SLA, but we aim for high reliability. AI may occasionally misunderstand orders—review is your responsibility.</li>
                            <li>• <strong>Liability & IP:</strong> We own the platform; you own your content (menus, customer data). Liability capped at fees paid in the last 12 months. You indemnify us for unlawful messaging.</li>
                            <li>• <strong>Governing Law:</strong> New York law. Disputes resolved in New York courts.</li>
                        </ul>
                    </div>

                    {/* Table of Contents */}
                    <div style={{ background: 'var(--glass-bg)', borderRadius: '16px', padding: '32px', marginBottom: '48px', border: '1px solid var(--glass-border)' }}>
                        <h2 style={{ fontSize: '1.25rem', color: 'var(--text-color)', marginBottom: '16px' }}>Table of Contents</h2>
                        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(250px, 1fr))', gap: '12px', fontSize: '0.9rem' }}>
                            <a href="#section-1" style={{ color: 'var(--primary-color)', textDecoration: 'none' }}>1. Acceptance of Terms</a>
                            <a href="#section-2" style={{ color: 'var(--primary-color)', textDecoration: 'none' }}>2. Service Description</a>
                            <a href="#section-3" style={{ color: 'var(--primary-color)', textDecoration: 'none' }}>3. Your Responsibilities</a>
                            <a href="#section-4" style={{ color: 'var(--primary-color)', textDecoration: 'none' }}>4. Messaging Limits & Deliverability</a>
                            <a href="#section-5" style={{ color: 'var(--primary-color)', textDecoration: 'none' }}>5. Fees & Billing</a>
                            <a href="#section-6" style={{ color: 'var(--primary-color)', textDecoration: 'none' }}>6. Term & Termination</a>
                            <a href="#section-7" style={{ color: 'var(--primary-color)', textDecoration: 'none' }}>7. Data Privacy & DPA</a>
                            <a href="#section-8" style={{ color: 'var(--primary-color)', textDecoration: 'none' }}>8. Intellectual Property</a>
                            <a href="#section-9" style={{ color: 'var(--primary-color)', textDecoration: 'none' }}>9. Service Levels & Support</a>
                            <a href="#section-10" style={{ color: 'var(--primary-color)', textDecoration: 'none' }}>10. Disclaimers & Warranties</a>
                            <a href="#section-11" style={{ color: 'var(--primary-color)', textDecoration: 'none' }}>11. Limitation of Liability</a>
                            <a href="#section-12" style={{ color: 'var(--primary-color)', textDecoration: 'none' }}>12. Indemnification</a>
                            <a href="#section-13" style={{ color: 'var(--primary-color)', textDecoration: 'none' }}>13. Governing Law & Disputes</a>
                            <a href="#section-14" style={{ color: 'var(--primary-color)', textDecoration: 'none' }}>14. Changes to These Terms</a>
                            <a href="#section-15" style={{ color: 'var(--primary-color)', textDecoration: 'none' }}>15. General Provisions</a>
                            <a href="#section-16" style={{ color: 'var(--primary-color)', textDecoration: 'none' }}>16. Contact Information</a>
                            <a href="#appendix-a" style={{ color: 'var(--primary-color)', textDecoration: 'none' }}>Appendix A: Restaurant Best Practices (SOP)</a>
                        </div>
                    </div>

                    <div className="prose" style={{ color: 'var(--text-muted)', lineHeight: 1.8 }}>

                        {/* Section 1: Acceptance of Terms */}
                        <section id="section-1" style={{ marginBottom: '48px' }}>
                            <h2 style={{ fontSize: '1.75rem', color: 'var(--text-color)', marginBottom: '24px' }}>1. Acceptance of Terms</h2>
                            <p style={{ marginBottom: '16px' }}>
                                These Terms of Service (the "Agreement" or "Terms") are a legally binding contract between you (the "Customer," "you," or "your")—which may be an individual restaurant owner, a restaurant entity, or a management company—and <strong>Settro Technologies Inc.</strong>, doing business as Settro ("Settro," "we," "us," or "our").
                            </p>
                            <p style={{ marginBottom: '16px' }}>
                                By signing up for the Service, clicking "I agree," or using any part of the Settro platform, you confirm that:
                            </p>
                            <ul style={{ listStyle: 'disc', paddingLeft: '24px', marginBottom: '24px', display: 'flex', flexDirection: 'column', gap: '8px' }}>
                                <li>You have read and understood these Terms and our <Link to="/privacy" style={{ color: 'var(--primary-color)' }}>Privacy Policy</Link>;</li>
                                <li>You are at least 18 years old and authorized to bind your business to this Agreement;</li>
                                <li>You agree to comply with all applicable laws, including TCPA, CTIA Guidelines, and SMS carrier regulations; and</li>
                                <li>You consent to receive service-related communications from us (account updates, billing notices, etc.).</li>
                            </ul>
                            <p style={{ fontWeight: 600, color: 'var(--text-color)' }}>
                                IF YOU DO NOT AGREE, DO NOT USE THE SERVICE.
                            </p>
                        </section>

                        {/* Section 2: Service Description */}
                        <section id="section-2" style={{ marginBottom: '48px' }}>
                            <h2 style={{ fontSize: '1.75rem', color: 'var(--text-color)', marginBottom: '24px' }}>2. Service Description</h2>
                            <p style={{ marginBottom: '16px' }}>
                                Settro provides an <strong>AI-powered text-to-order platform</strong> for restaurants. We help you accept orders, answer customer questions, and engage patrons via SMS, Facebook Messenger, and Instagram Direct Messages.
                            </p>
                            <p style={{ marginBottom: '16px' }}>
                                Certain features require third-party platform approval, account configuration, and ongoing compliance status.
                            </p>
                            <p style={{ marginBottom: '16px' }}>
                                <strong>Core Features:</strong>
                            </p>
                            <ul style={{ listStyle: 'disc', paddingLeft: '24px', marginBottom: '24px', display: 'flex', flexDirection: 'column', gap: '8px' }}>
                                <li><strong>Missed-Call Text-Back:</strong> When customers call and you're busy, we automatically send a friendly SMS inviting them to order via text.</li>
                                <li><strong>Text-to-Order AI:</strong> Our conversational AI understands orders (including customizations), confirms details, and forwards completed orders to your staff via SMS, email, or integrations (e.g., POS, kitchen display).</li>
                                <li><strong>Facebook Messenger & Instagram Direct:</strong> Accept orders and answer questions on these platforms using the same AI engine.</li>
                                <li><strong>Order Memory & Personalization:</strong> The AI remembers returning customers' preferences (with their consent) and suggests favorites.</li>
                                <li><strong>Review Requests & Upsells:</strong> After order completion, we can send optional review invitations or promotional messages (if you have consent).</li>
                                <li><strong>Staff Notifications:</strong> Real-time alerts to your team when orders arrive or need attention.</li>
                                <li><strong>Analytics Dashboard:</strong> View order volume, response times, customer sentiment, and more.</li>
                            </ul>
                            <p style={{ marginBottom: '16px' }}>
                                <strong>Channels & Technical Details:</strong>
                            </p>
                            <ul style={{ listStyle: 'disc', paddingLeft: '24px', marginBottom: '24px', display: 'flex', flexDirection: 'column', gap: '8px' }}>
                                <li><strong>SMS:</strong> We use Twilio for SMS delivery and phone-number infrastructure, including A2P 10DLC registration workflows.</li>
                                <li><strong>Facebook Messenger & Instagram Direct:</strong> You authorize us to connect to your Meta Business account and manage messages on your behalf.</li>
                                <li><strong>Integrations:</strong> Optional connections to POS systems, kitchen displays, or CRM platforms (subject to third-party availability).</li>
                            </ul>
                            <p>
                                <strong>Right to Modify:</strong> We may update, add, or remove features at any time. Material changes will be announced via email or in-app notice. We are not liable for downtime or disruption caused by updates.
                            </p>
                        </section>

                        {/* Section 3: Your Responsibilities */}
                        <section id="section-3" style={{ marginBottom: '48px' }}>
                            <h2 style={{ fontSize: '1.75rem', color: 'var(--text-color)', marginBottom: '24px' }}>3. Your Responsibilities</h2>

                            <h3 style={{ fontSize: '1.25rem', color: 'var(--text-color)', marginTop: '32px', marginBottom: '16px' }}>3.1 A2P 10DLC Registration & Compliance</h3>
                            <p style={{ marginBottom: '16px' }}>
                                <strong>SMS messaging requires carrier registration.</strong> You agree to:
                            </p>
                            <ul style={{ listStyle: 'disc', paddingLeft: '24px', marginBottom: '24px', display: 'flex', flexDirection: 'column', gap: '8px' }}>
                                <li>Provide accurate business information (legal name, EIN/Tax ID, address, website) for A2P 10DLC registration;</li>
                                <li>Respond promptly to carrier verification requests (may include business documentation);</li>
                                <li>Maintain your business information current—notify us of any changes within 10 business days; and</li>
                                <li>Bear sole responsibility for registration delays or rejections caused by inaccurate or incomplete information.</li>
                            </ul>
                            <p>
                                <strong>We will handle the technical submission,</strong> but carriers make the final approval decision. If your registration is rejected or suspended, we will work with you to resolve it, but we cannot guarantee approval.
                            </p>

                            <h3 style={{ fontSize: '1.25rem', color: 'var(--text-color)', marginTop: '32px', marginBottom: '16px' }}>3.2 Consent Management (Critical for TCPA Compliance)</h3>
                            <p style={{ marginBottom: '16px' }}>
                                <strong>You must obtain proper consent</strong> before we send messages to any customer. Specifically:
                            </p>
                            <ul style={{ listStyle: 'disc', paddingLeft: '24px', marginBottom: '24px', display: 'flex', flexDirection: 'column', gap: '8px' }}>
                                <li><strong>Express Written Consent:</strong> For promotional or marketing messages (e.g., specials, upsells, review requests), you need clear, documented opt-in (e.g., checkbox on website, verbal confirmation logged, SMS keyword).</li>
                                <li><strong>Transactional Messages:</strong> Order confirmations and service-related texts (e.g., "Your order is ready") typically do not require prior consent, but customers must have initiated contact or have an existing relationship with you.</li>
                                <li><strong>Opt-Out Compliance:</strong> You agree to honor BYE, STOP, UNSUBSCRIBE, CANCEL, END, QUIT, or similar requests immediately. Our system processes these automatically, but you must not manually re-add opted-out numbers.</li>
                                <li><strong>Records:</strong> You are responsible for maintaining consent records. We log opt-ins/opt-outs in our system, but you should keep your own documentation (e.g., sign-up forms, website logs).</li>
                            </ul>
                            <div style={{ background: 'rgba(234, 179, 8, 0.1)', border: '1px solid rgba(234, 179, 8, 0.2)', borderRadius: '12px', padding: '24px', marginTop: '24px' }}>
                                <p style={{ color: '#facc15', fontSize: '0.95rem' }}>
                                    <strong>⚠️ Important:</strong> Failure to obtain proper consent can result in TCPA violations (up to $1,500 per unsolicited text), carrier suspension, or account termination. <strong>You bear full legal responsibility</strong> for compliance. We provide tools to help, but we cannot verify consent on your behalf.
                                </p>
                            </div>

                            <h3 style={{ fontSize: '1.25rem', color: 'var(--text-color)', marginTop: '32px', marginBottom: '16px' }}>3.3 Content & Menu Accuracy</h3>
                            <p style={{ marginBottom: '16px' }}>
                                You are solely responsible for:
                            </p>
                            <ul style={{ listStyle: 'disc', paddingLeft: '24px', marginBottom: '24px', display: 'flex', flexDirection: 'column', gap: '8px' }}>
                                <li><strong>Menu Data:</strong> Providing accurate, up-to-date menu items, prices, descriptions, ingredients, and allergen information. The AI relies on the data you provide—errors can lead to incorrect orders or customer harm.</li>
                                <li><strong>Order Review:</strong> While our AI is highly accurate, you must review and confirm all orders before preparation. The AI may occasionally misinterpret complex requests or special instructions.</li>
                                <li><strong>Health & Safety Compliance:</strong> Ensuring all food handling, allergen disclosures, and safety practices meet local health department requirements.</li>
                                <li><strong>Legal Compliance:</strong> You may not use the Service to sell prohibited items (e.g., alcohol to minors, cannabis where illegal, prescription drugs) or engage in any unlawful activity.</li>
                            </ul>

                            <h3 style={{ fontSize: '1.25rem', color: 'var(--text-color)', marginTop: '32px', marginBottom: '16px' }}>3.4 Prohibited Content & Conduct</h3>
                            <p style={{ marginBottom: '16px' }}>
                                You agree NOT to:
                            </p>
                            <ul style={{ listStyle: 'disc', paddingLeft: '24px', marginBottom: '24px', display: 'flex', flexDirection: 'column', gap: '8px' }}>
                                <li>Send spam, unsolicited bulk messages, or messages to purchased/scraped lists;</li>
                                <li>Use the Service for phishing, fraud, or deceptive practices;</li>
                                <li>Send messages containing hate speech, harassment, threats, or illegal content;</li>
                                <li>Violate any person's privacy, intellectual property rights, or other legal rights;</li>
                                <li>Attempt to reverse-engineer, hack, or compromise the Service's security;</li>
                                <li>Share your login credentials or allow unauthorized access to your account; or</li>
                                <li>Use the Service in any way that violates TCPA, CTIA Guidelines, Meta Platform Policies, or applicable laws.</li>
                            </ul>
                            <p>
                                <strong>Enforcement:</strong> We reserve the right to suspend or terminate your account immediately if we detect prohibited activity, receive abuse complaints, or are notified of violations by carriers or platforms.
                            </p>

                            <h3 style={{ fontSize: '1.25rem', color: 'var(--text-color)', marginTop: '32px', marginBottom: '16px' }}>3.5 Account Security</h3>
                            <p style={{ marginBottom: '16px' }}>
                                You agree to:
                            </p>
                            <ul style={{ listStyle: 'disc', paddingLeft: '24px', marginBottom: '24px', display: 'flex', flexDirection: 'column', gap: '8px' }}>
                                <li>Keep your login credentials confidential and secure;</li>
                                <li>Notify us immediately (at support@settro.net) if you suspect unauthorized access; and</li>
                                <li>Accept responsibility for all activity under your account.</li>
                            </ul>
                            <p>
                                We are not liable for losses caused by unauthorized use of your account if you fail to maintain security.
                            </p>
                        </section>

                        {/* Section 4: Messaging Limits & Deliverability */}
                        <section id="section-4" style={{ marginBottom: '48px' }}>
                            <h2 style={{ fontSize: '1.75rem', color: 'var(--text-color)', marginBottom: '24px' }}>4. Messaging Limits & Deliverability</h2>

                            <h3 style={{ fontSize: '1.25rem', color: 'var(--text-color)', marginTop: '32px', marginBottom: '16px' }}>4.1 Carrier-Imposed Limits</h3>
                            <p style={{ marginBottom: '16px' }}>
                                SMS carriers (AT&T, Verizon, T-Mobile, etc.) enforce rate limits and filtering rules to prevent spam. <strong>We do not control these limits.</strong> Typical constraints include:
                            </p>
                            <ul style={{ listStyle: 'disc', paddingLeft: '24px', marginBottom: '24px', display: 'flex', flexDirection: 'column', gap: '8px' }}>
                                <li><strong>Volume Limits:</strong> Newly registered numbers may have daily message caps (e.g., 500-2,000 messages/day). Limits increase over time with good sending reputation.</li>
                                <li><strong>Content Filtering:</strong> Messages containing certain keywords, excessive links, or suspicious patterns may be flagged or blocked.</li>
                                <li><strong>Opt-Out Enforcement:</strong> Carriers may automatically block your number if you repeatedly message opted-out recipients.</li>
                            </ul>
                            <p>
                                <strong>We will monitor your sending reputation and alert you if carriers flag your account,</strong> but we cannot guarantee delivery of every message.
                            </p>

                            <h3 style={{ fontSize: '1.25rem', color: 'var(--text-color)', marginTop: '32px', marginBottom: '16px' }}>4.2 Delivery Disclaimers</h3>
                            <p style={{ fontWeight: 600, color: 'var(--text-color)', marginBottom: '16px' }}>
                                WE DO NOT GUARANTEE:
                            </p>
                            <ul style={{ listStyle: 'disc', paddingLeft: '24px', marginBottom: '24px', display: 'flex', flexDirection: 'column', gap: '8px' }}>
                                <li>100% message delivery (messages may fail due to carrier issues, network congestion, invalid numbers, or filtering);</li>
                                <li>Instant delivery (most messages arrive in seconds, but delays of minutes or hours can occur);</li>
                                <li>Delivery to international numbers (our Service is optimized for U.S. and Canadian numbers); or</li>
                                <li>Compatibility with all devices or carriers (some prepaid plans or VoIP numbers may not support SMS).</li>
                            </ul>
                            <p>
                                <strong>Retry & Alerts:</strong> If a message fails, we will attempt to retry (up to 3 times) and notify you via dashboard alert or email. <strong>You are responsible for having backup communication methods</strong> (e.g., phone calls, email) if critical messages fail.
                            </p>

                            <h3 style={{ fontSize: '1.25rem', color: 'var(--text-color)', marginTop: '32px', marginBottom: '16px' }}>4.3 Meta Platform Policies (Facebook Messenger & Instagram)</h3>
                            <p style={{ marginBottom: '16px' }}>
                                Facebook Messenger and Instagram messaging are subject to <strong>Meta's Platform Policies</strong> and API rate limits. Meta may:
                            </p>
                            <ul style={{ listStyle: 'disc', paddingLeft: '24px', marginBottom: '24px', display: 'flex', flexDirection: 'column', gap: '8px' }}>
                                <li>Throttle or block messages that violate their policies (e.g., spam, misleading content);</li>
                                <li>Suspend or revoke API access if they detect abuse; or</li>
                                <li>Change API functionality, rate limits, or availability at any time.</li>
                            </ul>
                            <p>
                                <strong>We will make reasonable efforts to comply with Meta's requirements,</strong> but we are not liable for disruptions caused by Meta's policy changes or enforcement actions.
                            </p>
                        </section>

                        {/* Section 5: Fees & Billing */}
                        <section id="section-5" style={{ marginBottom: '48px' }}>
                            <h2 style={{ fontSize: '1.75rem', color: 'var(--text-color)', marginBottom: '24px' }}>5. Fees & Billing</h2>

                            <h3 style={{ fontSize: '1.25rem', color: 'var(--text-color)', marginTop: '32px', marginBottom: '16px' }}>5.1 Subscription Fees</h3>
                            <p style={{ marginBottom: '16px' }}>
                                <strong>Standard Monthly Plans (as of February 26, 2026):</strong> Settro Minimal ($29/month), Settro Growth ($59/month), and Settro Scale ($89/month). Enterprise/custom pricing may apply for multi-location or custom integration agreements.
                            </p>
                            <p style={{ marginBottom: '16px' }}>
                                <strong>What's Included:</strong>
                            </p>
                            <ul style={{ listStyle: 'disc', paddingLeft: '24px', marginBottom: '24px', display: 'flex', flexDirection: 'column', gap: '8px' }}>
                                <li>Messaging support for SMS, Facebook Messenger, and Instagram Direct Messages (subject to platform availability and approvals);</li>
                                <li>A2P 10DLC registration and phone number provisioning (one dedicated number per location);</li>
                                <li>Access to all features (AI ordering, missed-call text-back, order memory, analytics); and</li>
                                <li>Standard email and chat support.</li>
                            </ul>
                            <p>
                                <strong>Multi-Location Discounts:</strong> 10% off for 3+ locations, 15% off for 5+ locations (contact sales for custom pricing).
                            </p>

                            <h3 style={{ fontSize: '1.25rem', color: 'var(--text-color)', marginTop: '32px', marginBottom: '16px' }}>5.2 Optional Fees</h3>
                            <ul style={{ listStyle: 'disc', paddingLeft: '24px', marginBottom: '24px', display: 'flex', flexDirection: 'column', gap: '8px' }}>
                                <li><strong>Premium Integrations:</strong> Advanced POS or CRM integrations may incur additional setup or monthly fees (quoted separately).</li>
                            </ul>

                            <h3 style={{ fontSize: '1.25rem', color: 'var(--text-color)', marginTop: '32px', marginBottom: '16px' }}>5.3 Billing & Payment</h3>
                            <p style={{ marginBottom: '16px' }}>
                                <strong>Payment Method:</strong> We accept major credit/debit cards via Stripe. You authorize us to charge your card automatically on your billing date.
                            </p>
                            <p style={{ marginBottom: '16px' }}>
                                <strong>Billing Cycle:</strong> Monthly (billed on the same day each month, starting from your signup date).
                            </p>
                            <p style={{ marginBottom: '16px' }}>
                                <strong>Failed Payments:</strong> If a charge fails, we will:
                            </p>
                            <ul style={{ listStyle: 'disc', paddingLeft: '24px', marginBottom: '24px', display: 'flex', flexDirection: 'column', gap: '8px' }}>
                                <li>Send you an email notification;</li>
                                <li>Retry the charge up to 3 times over 10 days; and</li>
                                <li>Suspend your Service if payment is not received within 15 days of the due date.</li>
                            </ul>
                            <p>
                                <strong>You are responsible for keeping your payment information current.</strong> We are not liable for service interruptions caused by failed payments.
                            </p>

                            <h3 style={{ fontSize: '1.25rem', color: 'var(--text-color)', marginTop: '32px', marginBottom: '16px' }}>5.4 Price Changes</h3>
                            <p style={{ marginBottom: '16px' }}>
                                We may change our pricing at any time. <strong>For existing customers,</strong> we will provide at least <strong>30 days' advance notice</strong> via email. Price changes take effect on your next renewal date. If you do not agree to a price increase, you may cancel before the new rate applies.
                            </p>

                            <h3 style={{ fontSize: '1.25rem', color: 'var(--text-color)', marginTop: '32px', marginBottom: '16px' }}>5.5 Refunds</h3>
                            <p style={{ marginBottom: '16px' }}>
                                <strong>General Policy:</strong> Fees are non-refundable, except as follows:
                            </p>
                            <ul style={{ listStyle: 'disc', paddingLeft: '24px', marginBottom: '24px', display: 'flex', flexDirection: 'column', gap: '8px' }}>
                                <li><strong>First 14 Days:</strong> If we fail to deliver the Service as described (e.g., cannot complete A2P registration, AI does not function), you may request a full refund within 14 days of signup.</li>
                                <li><strong>Service Outages:</strong> If our Service is down for more than 48 consecutive hours due to our fault, you may request a pro-rated credit for the affected period.</li>
                                <li><strong>Erroneous Charges:</strong> If we bill you in error, we will issue a refund or credit within 10 business days.</li>
                            </ul>
                            <p>
                                <strong>To request a refund,</strong> contact support@settro.net with your account details and reason. Refunds are processed to the original payment method within 10 business days of approval.
                            </p>
                            <p style={{ marginTop: '16px' }}>
                                <strong>Promotional Guarantees:</strong> Any promotional guarantees are subject to separate written offer terms and are not automatic unless explicitly stated in your order form or invoice.
                            </p>

                            <h3 style={{ fontSize: '1.25rem', color: 'var(--text-color)', marginTop: '32px', marginBottom: '16px' }}>5.6 Taxes</h3>
                            <p>
                                All fees are exclusive of taxes. <strong>You are responsible for all sales, use, VAT, or other taxes</strong> imposed by your jurisdiction. If we are required to collect taxes, we will add them to your invoice.
                            </p>
                        </section>

                        {/* Section 6: Term & Termination */}
                        <section id="section-6" style={{ marginBottom: '48px' }}>
                            <h2 style={{ fontSize: '1.75rem', color: 'var(--text-color)', marginBottom: '24px' }}>6. Term & Termination</h2>

                            <h3 style={{ fontSize: '1.25rem', color: 'var(--text-color)', marginTop: '32px', marginBottom: '16px' }}>6.1 Subscription Term</h3>
                            <p style={{ marginBottom: '16px' }}>
                                <strong>Month-to-Month:</strong> Your subscription continues on a monthly basis until you or we terminate it. There are <strong>no long-term contracts or commitments</strong> (unless you opt for an annual prepay plan).
                            </p>

                            <h3 style={{ fontSize: '1.25rem', color: 'var(--text-color)', marginTop: '32px', marginBottom: '16px' }}>6.2 Cancellation by You</h3>
                            <p style={{ marginBottom: '16px' }}>
                                <strong>You may cancel at any time</strong> by:
                            </p>
                            <ul style={{ listStyle: 'disc', paddingLeft: '24px', marginBottom: '24px', display: 'flex', flexDirection: 'column', gap: '8px' }}>
                                <li>Clicking "Cancel Subscription" in your account dashboard; or</li>
                                <li>Emailing support@settro.net with your account details and cancellation request.</li>
                            </ul>
                            <p>
                                <strong>Effective Date:</strong> Cancellations take effect at the end of your current billing period. You will retain access to the Service until then. <strong>No refunds for partial months.</strong>
                            </p>

                            <h3 style={{ fontSize: '1.25rem', color: 'var(--text-color)', marginTop: '32px', marginBottom: '16px' }}>6.3 Termination by Us</h3>
                            <p style={{ marginBottom: '16px' }}>
                                We may suspend or terminate your account immediately if:
                            </p>
                            <ul style={{ listStyle: 'disc', paddingLeft: '24px', marginBottom: '24px', display: 'flex', flexDirection: 'column', gap: '8px' }}>
                                <li>You violate these Terms (e.g., sending spam, prohibited content, or failing to honor opt-outs);</li>
                                <li>Your account is flagged by carriers or platforms for abuse;</li>
                                <li>You fail to pay fees within 15 days of the due date;</li>
                                <li>We are required to do so by law, court order, or regulatory authority; or</li>
                                <li>We discontinue the Service entirely (with at least 60 days' notice and a pro-rated refund).</li>
                            </ul>
                            <p>
                                <strong>Notice:</strong> We will attempt to notify you via email before termination (except in cases of urgent abuse or legal requirement), but we are not obligated to provide advance warning.
                            </p>

                            <h3 style={{ fontSize: '1.25rem', color: 'var(--text-color)', marginTop: '32px', marginBottom: '16px' }}>6.4 Effect of Termination</h3>
                            <p style={{ marginBottom: '16px' }}>
                                Upon termination:
                            </p>
                            <ul style={{ listStyle: 'disc', paddingLeft: '24px', marginBottom: '24px', display: 'flex', flexDirection: 'column', gap: '8px' }}>
                                <li><strong>Access Ends:</strong> You lose access to the dashboard, AI features, and messaging capabilities.</li>
                                <li><strong>Data Retention:</strong> We will retain your data (orders, customer info, analytics) for 90 days after termination, then delete it (unless required by law to retain longer). You may request an export of your data within 30 days of cancellation by contacting support@settro.net.</li>
                                <li><strong>Phone Numbers:</strong> Your dedicated phone number(s) may be reassigned to other customers after 60 days unless you request a transfer to your own carrier (additional fees may apply).</li>
                                <li><strong>Outstanding Fees:</strong> You remain responsible for all unpaid fees, overages, and charges incurred before termination.</li>
                            </ul>
                        </section>

                        {/* Section 7: Data Privacy & DPA */}
                        <section id="section-7" style={{ marginBottom: '48px' }}>
                            <h2 style={{ fontSize: '1.75rem', color: 'var(--text-color)', marginBottom: '24px' }}>7. Data Privacy & DPA</h2>

                            <h3 style={{ fontSize: '1.25rem', color: 'var(--text-color)', marginTop: '32px', marginBottom: '16px' }}>7.1 Privacy Policy</h3>
                            <p style={{ marginBottom: '16px' }}>
                                Our collection, use, and protection of your data (and your customers' data) is governed by our <Link to="/privacy" style={{ color: 'var(--primary-color)' }}>Privacy Policy</Link>. By using the Service, you agree to the practices described therein.
                            </p>

                            <h3 style={{ fontSize: '1.25rem', color: 'var(--text-color)', marginTop: '32px', marginBottom: '16px' }}>7.2 Data Processing Agreement (DPA)</h3>
                            <p style={{ marginBottom: '16px' }}>
                                <strong>If you are subject to GDPR, CCPA/CPRA, or other data protection laws,</strong> we will enter into a Data Processing Agreement (DPA) with you upon request. The DPA will:
                            </p>
                            <ul style={{ listStyle: 'disc', paddingLeft: '24px', marginBottom: '24px', display: 'flex', flexDirection: 'column', gap: '8px' }}>
                                <li>Clarify our role as a "Service Provider" or "Processor" (and yours as "Controller");</li>
                                <li>Detail our security measures and data handling practices;</li>
                                <li>Outline subprocessor disclosures (see Privacy Policy Section 8); and</li>
                                <li>Provide breach notification procedures and data subject rights fulfillment processes.</li>
                            </ul>
                            <p>
                                <strong>To request a DPA,</strong> contact privacy@settro.net. We will execute a DPA within 10 business days.
                            </p>

                            <h3 style={{ fontSize: '1.25rem', color: 'var(--text-color)', marginTop: '32px', marginBottom: '16px' }}>7.3 Your Obligations</h3>
                            <p style={{ marginBottom: '16px' }}>
                                You agree to:
                            </p>
                            <ul style={{ listStyle: 'disc', paddingLeft: '24px', marginBottom: '24px', display: 'flex', flexDirection: 'column', gap: '8px' }}>
                                <li><strong>Post a Privacy Notice:</strong> Inform your customers (in your own privacy policy or website footer) that you use a third-party service (Settro) to process orders via text and that their data may be shared with us and our subprocessors.</li>
                                <li><strong>Obtain Consent:</strong> Ensure you have legal authority to share customer data (names, phone numbers, order details) with us.</li>
                                <li><strong>Honor Data Rights:</strong> If a customer requests access, deletion, or correction of their data, notify us at privacy@settro.net and we will assist (response time: 10 business days).</li>
                            </ul>
                        </section>

                        {/* Section 8: Intellectual Property */}
                        <section id="section-8" style={{ marginBottom: '48px' }}>
                            <h2 style={{ fontSize: '1.75rem', color: 'var(--text-color)', marginBottom: '24px' }}>8. Intellectual Property</h2>

                            <h3 style={{ fontSize: '1.25rem', color: 'var(--text-color)', marginTop: '32px', marginBottom: '16px' }}>8.1 Our IP (Platform, AI, Branding)</h3>
                            <p style={{ marginBottom: '16px' }}>
                                <strong>We own all rights</strong> to the Settro platform, software, AI models, algorithms, branding (logos, trademarks), and any documentation or materials we provide. You receive a <strong>limited, non-exclusive, non-transferable license</strong> to access and use the Service during your subscription term, solely for your restaurant's internal operations.
                            </p>
                            <p style={{ marginBottom: '16px' }}>
                                <strong>You may NOT:</strong>
                            </p>
                            <ul style={{ listStyle: 'disc', paddingLeft: '24px', marginBottom: '24px', display: 'flex', flexDirection: 'column', gap: '8px' }}>
                                <li>Copy, modify, reverse-engineer, or create derivative works of our software or AI;</li>
                                <li>Resell, sublicense, or white-label the Service to third parties;</li>
                                <li>Use our trademarks or branding without written permission; or</li>
                                <li>Extract or scrape our AI training data, prompts, or proprietary algorithms.</li>
                            </ul>

                            <h3 style={{ fontSize: '1.25rem', color: 'var(--text-color)', marginTop: '32px', marginBottom: '16px' }}>8.2 Your IP (Content, Menus, Customer Data)</h3>
                            <p style={{ marginBottom: '16px' }}>
                                <strong>You own all rights</strong> to the content you provide (menus, descriptions, photos, customer lists, order data). By using the Service, you grant us a <strong>limited license</strong> to:
                            </p>
                            <ul style={{ listStyle: 'disc', paddingLeft: '24px', marginBottom: '24px', display: 'flex', flexDirection: 'column', gap: '8px' }}>
                                <li>Store, process, and display your content as necessary to provide the Service;</li>
                                <li>Use your menu data to train and improve our AI (in aggregated, de-identified form); and</li>
                                <li>Display your restaurant name and logo in our customer case studies or marketing materials (unless you opt out by emailing support@settro.net).</li>
                            </ul>
                            <p>
                                <strong>This license ends when you cancel your subscription,</strong> except for aggregated/anonymized data used for AI training (which we may retain indefinitely).
                            </p>

                            <h3 style={{ fontSize: '1.25rem', color: 'var(--text-color)', marginTop: '32px', marginBottom: '16px' }}>8.3 Feedback & Suggestions</h3>
                            <p>
                                If you provide feedback, feature requests, or suggestions to us (e.g., via support tickets, surveys, or calls), you grant us an <strong>unlimited, perpetual, royalty-free license</strong> to use, implement, and commercialize your ideas without compensation or attribution. (This helps us improve the Service for all customers.)
                            </p>
                        </section>

                        {/* Section 9: Service Levels & Support */}
                        <section id="section-9" style={{ marginBottom: '48px' }}>
                            <h2 style={{ fontSize: '1.75rem', color: 'var(--text-color)', marginBottom: '24px' }}>9. Service Levels & Support</h2>

                            <h3 style={{ fontSize: '1.25rem', color: 'var(--text-color)', marginTop: '32px', marginBottom: '16px' }}>9.1 Service Availability</h3>
                            <p style={{ marginBottom: '16px' }}>
                                We aim for <strong>high reliability and uptime,</strong> but we do not offer a formal Service Level Agreement (SLA) or uptime guarantee at this time. The Service may be unavailable due to:
                            </p>
                            <ul style={{ listStyle: 'disc', paddingLeft: '24px', marginBottom: '24px', display: 'flex', flexDirection: 'column', gap: '8px' }}>
                                <li>Scheduled maintenance (we will notify you at least 24 hours in advance);</li>
                                <li>Emergency maintenance or security patches (may occur without notice);</li>
                                <li>Third-party outages (e.g., cloud hosting, SMS carriers, Meta APIs); or</li>
                                <li>Force majeure events (natural disasters, cyberattacks, government actions, etc.).</li>
                            </ul>
                            <p>
                                <strong>We are not liable for revenue loss or damages caused by Service downtime,</strong> except as provided in Section 5.5 (Refunds).
                            </p>

                            <h3 style={{ fontSize: '1.25rem', color: 'var(--text-color)', marginTop: '32px', marginBottom: '16px' }}>9.2 Support Channels</h3>
                            <p style={{ marginBottom: '16px' }}>
                                We provide support via:
                            </p>
                            <ul style={{ listStyle: 'disc', paddingLeft: '24px', marginBottom: '24px', display: 'flex', flexDirection: 'column', gap: '8px' }}>
                                <li><strong>Email:</strong> support@settro.net (response time: within 24 hours on business days);</li>
                                <li><strong>Live Chat:</strong> Available in your dashboard during business hours (Monday-Friday, 9am-6pm ET); and</li>
                                <li><strong>Knowledge Base:</strong> Self-service articles, FAQs, and video tutorials at help.settro.net.</li>
                            </ul>
                            <p style={{ marginBottom: '16px' }}>
                                <strong>Scope of Support:</strong> We assist with account setup, feature usage, troubleshooting, and A2P registration. We do <strong>not</strong> provide:
                            </p>
                            <ul style={{ listStyle: 'disc', paddingLeft: '24px', marginBottom: '24px', display: 'flex', flexDirection: 'column', gap: '8px' }}>
                                <li>Menu creation or content writing (you provide your own menu data);</li>
                                <li>Custom software development or API integrations (unless purchased separately);</li>
                                <li>Legal or compliance advice (consult your attorney for TCPA/regulatory questions); or</li>
                                <li>Marketing or business strategy consulting.</li>
                            </ul>

                            <h3 style={{ fontSize: '1.25rem', color: 'var(--text-color)', marginTop: '32px', marginBottom: '16px' }}>9.3 AI Accuracy & Human Oversight</h3>
                            <div style={{ background: 'rgba(234, 179, 8, 0.1)', border: '1px solid rgba(234, 179, 8, 0.2)', borderRadius: '12px', padding: '24px', marginTop: '24px' }}>
                                <p style={{ color: '#facc15', fontSize: '0.95rem' }}>
                                    <strong>⚠️ Important:</strong> Our AI is highly accurate but <strong>not perfect.</strong> It may occasionally misunderstand complex orders, slang, or ambiguous requests. <strong>You are responsible for reviewing all orders before preparation</strong> and for having staff available to handle edge cases.
                                </p>
                            </div>
                        </section>

                        {/* Section 10: Disclaimers & Warranties */}
                        <section id="section-10" style={{ marginBottom: '48px' }}>
                            <h2 style={{ fontSize: '1.75rem', color: 'var(--text-color)', marginBottom: '24px' }}>10. Disclaimers & Warranties</h2>
                            <p style={{ fontWeight: 600, color: 'var(--text-color)', marginBottom: '16px', textTransform: 'uppercase' }}>
                                THE SERVICE IS PROVIDED "AS IS" AND "AS AVAILABLE" WITHOUT WARRANTIES OF ANY KIND, EITHER EXPRESS OR IMPLIED, INCLUDING BUT NOT LIMITED TO:
                            </p>
                            <ul style={{ listStyle: 'disc', paddingLeft: '24px', marginBottom: '24px', display: 'flex', flexDirection: 'column', gap: '8px', textTransform: 'uppercase' }}>
                                <li>Implied warranties of merchantability, fitness for a particular purpose, title, or non-infringement;</li>
                                <li>Guarantees of uninterrupted, timely, secure, or error-free operation;</li>
                                <li>Accuracy, reliability, or completeness of AI-generated content or order interpretations;</li>
                                <li>Compatibility with all devices, carriers, or third-party platforms; or</li>
                                <li>Freedom from viruses, malware, or other harmful components.</li>
                            </ul>
                            <p style={{ fontWeight: 600, color: 'var(--text-color)', marginBottom: '16px', textTransform: 'uppercase' }}>
                                WE DO NOT WARRANT THAT THE SERVICE WILL MEET YOUR SPECIFIC REQUIREMENTS, ACHIEVE ANY PARTICULAR BUSINESS RESULTS, OR INCREASE YOUR REVENUE.
                            </p>
                            <p style={{ marginBottom: '16px' }}>
                                <strong>Third-Party Services:</strong> We integrate with third-party platforms (Meta, SMS carriers, payment processors, etc.). <strong>We do not control these services and are not responsible for their availability, performance, or policy changes.</strong>
                            </p>
                            <p>
                                <strong>Jurisdictions That Do Not Allow Disclaimer of Warranties:</strong> Some states or countries do not allow exclusion of implied warranties. In such cases, the above disclaimers may not apply to you, and you may have additional rights under local law.
                            </p>
                        </section>

                        {/* Section 11: Limitation of Liability */}
                        <section id="section-11" style={{ marginBottom: '48px' }}>
                            <h2 style={{ fontSize: '1.75rem', color: 'var(--text-color)', marginBottom: '24px' }}>11. Limitation of Liability</h2>
                            <p style={{ fontWeight: 600, color: 'var(--text-color)', marginBottom: '16px', textTransform: 'uppercase' }}>
                                TO THE MAXIMUM EXTENT PERMITTED BY LAW, SETTRO, ITS AFFILIATES, OFFICERS, DIRECTORS, EMPLOYEES, CONTRACTORS, AND AGENTS SHALL NOT BE LIABLE FOR:
                            </p>
                            <ul style={{ listStyle: 'disc', paddingLeft: '24px', marginBottom: '24px', display: 'flex', flexDirection: 'column', gap: '8px', textTransform: 'uppercase' }}>
                                <li><strong>Indirect, incidental, special, consequential, or punitive damages,</strong> including but not limited to loss of profits, revenue, business opportunities, goodwill, data, or use;</li>
                                <li><strong>Damages arising from:</strong> (a) your inability to use or access the Service; (b) AI errors or misinterpreted orders; (c) message delivery failures or delays; (d) third-party service outages (carriers, Meta, hosting providers); (e) unauthorized access to your account or data; (f) security breaches or data loss; (g) compliance violations (TCPA, GDPR, etc.) resulting from your actions or failure to obtain consent; or (h) any content, conduct, or communications transmitted via the Service.</li>
                            </ul>
                            <p style={{ fontWeight: 600, color: 'var(--text-color)', marginBottom: '16px', textTransform: 'uppercase' }}>
                                IN NO EVENT SHALL OUR TOTAL LIABILITY TO YOU FOR ALL CLAIMS ARISING FROM OR RELATED TO THE SERVICE EXCEED THE AMOUNT YOU PAID US IN THE TWELVE (12) MONTHS IMMEDIATELY PRECEDING THE EVENT GIVING RISE TO LIABILITY.
                            </p>
                            <p style={{ marginBottom: '16px' }}>
                                <strong>Minimum Liability Cap:</strong> If you have paid us less than $100 in the preceding 12 months, our maximum liability is $100.
                            </p>
                            <p style={{ marginBottom: '16px' }}>
                                <strong>Exceptions:</strong> The above limitations do not apply to:
                            </p>
                            <ul style={{ listStyle: 'disc', paddingLeft: '24px', marginBottom: '24px', display: 'flex', flexDirection: 'column', gap: '8px' }}>
                                <li>Liability that cannot be excluded under applicable law (e.g., gross negligence, willful misconduct, fraud);</li>
                                <li>Personal injury or property damage caused by our negligence; or</li>
                                <li>Our indemnification obligations under Section 12.2 (where we indemnify you).</li>
                            </ul>
                            <p style={{ fontWeight: 600, color: 'var(--text-color)' }}>
                                THESE LIMITATIONS APPLY EVEN IF WE HAVE BEEN ADVISED OF THE POSSIBILITY OF SUCH DAMAGES.
                            </p>
                        </section>

                        {/* Section 12: Indemnification */}
                        <section id="section-12" style={{ marginBottom: '48px' }}>
                            <h2 style={{ fontSize: '1.75rem', color: 'var(--text-color)', marginBottom: '24px' }}>12. Indemnification</h2>

                            <h3 style={{ fontSize: '1.25rem', color: 'var(--text-color)', marginTop: '32px', marginBottom: '16px' }}>12.1 You Indemnify Us</h3>
                            <p style={{ marginBottom: '16px' }}>
                                <strong>You agree to indemnify, defend, and hold harmless Settro and its affiliates, officers, directors, employees, and agents</strong> from and against any and all claims, liabilities, damages, losses, costs, and expenses (including reasonable attorneys' fees and court costs) arising from or related to:
                            </p>
                            <ul style={{ listStyle: 'disc', paddingLeft: '24px', marginBottom: '24px', display: 'flex', flexDirection: 'column', gap: '8px' }}>
                                <li><strong>Your Use of the Service:</strong> Including your content, menus, messages, and customer communications;</li>
                                <li><strong>Violation of These Terms:</strong> Including prohibited conduct, content violations, or failure to comply with your responsibilities;</li>
                                <li><strong>TCPA or Consent Violations:</strong> Claims that you sent unsolicited texts, failed to honor opt-outs, or did not obtain proper consent;</li>
                                <li><strong>Third-Party Rights:</strong> Claims that your content or actions violate someone's intellectual property, privacy, or other rights;</li>
                                <li><strong>Regulatory Actions:</strong> Fines, penalties, or enforcement actions by carriers, FTC, FCC, state attorneys general, or other authorities resulting from your conduct; and</li>
                                <li><strong>Food Safety or Product Liability:</strong> Claims related to allergen exposure, foodborne illness, incorrect orders, or product defects (you are solely responsible for your food and service quality).</li>
                            </ul>
                            <p>
                                <strong>Process:</strong> If we receive a claim covered by your indemnity, we will notify you and give you control of the defense (with counsel of your choice). You may not settle any claim without our prior written consent. We may participate in the defense at our own expense.
                            </p>

                            <h3 style={{ fontSize: '1.25rem', color: 'var(--text-color)', marginTop: '32px', marginBottom: '16px' }}>12.2 We Indemnify You (Limited)</h3>
                            <p style={{ marginBottom: '16px' }}>
                                <strong>We agree to indemnify and defend you</strong> against third-party claims that the Settro platform itself (excluding your content and use) <strong>infringes a U.S. patent, copyright, or trademark,</strong> provided that:
                            </p>
                            <ul style={{ listStyle: 'disc', paddingLeft: '24px', marginBottom: '24px', display: 'flex', flexDirection: 'column', gap: '8px' }}>
                                <li>You notify us in writing within 10 days of receiving the claim;</li>
                                <li>You give us sole control of the defense and settlement; and</li>
                                <li>You reasonably cooperate with us in the defense.</li>
                            </ul>
                            <p style={{ marginBottom: '16px' }}>
                                <strong>Our Remedies:</strong> If the Service is found to infringe, or we believe it may infringe, we may (at our option):
                            </p>
                            <ul style={{ listStyle: 'disc', paddingLeft: '24px', marginBottom: '24px', display: 'flex', flexDirection: 'column', gap: '8px' }}>
                                <li>Obtain a license for you to continue using it;</li>
                                <li>Modify the Service to be non-infringing; or</li>
                                <li>Terminate your subscription and refund any prepaid, unused fees.</li>
                            </ul>
                            <p style={{ fontWeight: 600, color: 'var(--text-color)', marginBottom: '16px', textTransform: 'uppercase' }}>
                                THIS SECTION 12.2 STATES OUR ENTIRE LIABILITY AND YOUR EXCLUSIVE REMEDY FOR INFRINGEMENT CLAIMS.
                            </p>
                            <p>
                                <strong>Exclusions:</strong> We do not indemnify you for claims arising from: (a) your content or use; (b) modifications you make to the Service; (c) use in combination with third-party products; or (d) your continued use after we notify you to stop due to infringement.
                            </p>
                        </section>

                        {/* Section 13: Governing Law & Disputes */}
                        <section id="section-13" style={{ marginBottom: '48px' }}>
                            <h2 style={{ fontSize: '1.75rem', color: 'var(--text-color)', marginBottom: '24px' }}>13. Governing Law & Disputes</h2>

                            <h3 style={{ fontSize: '1.25rem', color: 'var(--text-color)', marginTop: '32px', marginBottom: '16px' }}>13.1 Governing Law</h3>
                            <p style={{ marginBottom: '16px' }}>
                                These Terms and any disputes arising from or related to the Service shall be governed by and construed in accordance with <strong>the laws of the State of New York,</strong> without regard to its conflict of laws principles.
                            </p>

                            <h3 style={{ fontSize: '1.25rem', color: 'var(--text-color)', marginTop: '32px', marginBottom: '16px' }}>13.2 Venue & Jurisdiction</h3>
                            <p style={{ marginBottom: '16px' }}>
                                <strong>You agree that any legal action or proceeding</strong> arising from or related to these Terms or the Service shall be brought exclusively in the <strong>state or federal courts located in New York County, New York.</strong> You consent to the personal jurisdiction of these courts and waive any objection to venue or inconvenient forum.
                            </p>

                            <h3 style={{ fontSize: '1.25rem', color: 'var(--text-color)', marginTop: '32px', marginBottom: '16px' }}>13.3 Informal Dispute Resolution</h3>
                            <p style={{ marginBottom: '16px' }}>
                                <strong>Before filing a lawsuit,</strong> we encourage you to contact us at support@settro.net to try to resolve the dispute informally. We will make a good-faith effort to resolve most issues within 30 days.
                            </p>

                            <h3 style={{ fontSize: '1.25rem', color: 'var(--text-color)', marginTop: '32px', marginBottom: '16px' }}>13.4 No Class Actions</h3>
                            <p style={{ fontWeight: 600, color: 'var(--text-color)', marginBottom: '16px', textTransform: 'uppercase' }}>
                                YOU AGREE THAT ANY DISPUTE WILL BE RESOLVED ON AN INDIVIDUAL BASIS. YOU WAIVE YOUR RIGHT TO PARTICIPATE IN A CLASS ACTION, CLASS ARBITRATION, OR OTHER REPRESENTATIVE PROCEEDING.
                            </p>

                            <h3 style={{ fontSize: '1.25rem', color: 'var(--text-color)', marginTop: '32px', marginBottom: '16px' }}>13.5 One-Year Limitation Period</h3>
                            <p>
                                <strong>You must bring any claim within one (1) year</strong> of the date the cause of action arises, or the claim is permanently barred.
                            </p>
                        </section>

                        {/* Section 14: Changes to These Terms */}
                        <section id="section-14" style={{ marginBottom: '48px' }}>
                            <h2 style={{ fontSize: '1.75rem', color: 'var(--text-color)', marginBottom: '24px' }}>14. Changes to These Terms</h2>
                            <p style={{ marginBottom: '16px' }}>
                                We may update these Terms from time to time to reflect:
                            </p>
                            <ul style={{ listStyle: 'disc', paddingLeft: '24px', marginBottom: '24px', display: 'flex', flexDirection: 'column', gap: '8px' }}>
                                <li>Changes to the Service (new features, integrations);</li>
                                <li>Legal or regulatory requirements;</li>
                                <li>Business policy updates; or</li>
                                <li>Clarifications or corrections.</li>
                            </ul>
                            <p style={{ marginBottom: '16px' }}>
                                <strong>Notice of Changes:</strong>
                            </p>
                            <ul style={{ listStyle: 'disc', paddingLeft: '24px', marginBottom: '24px', display: 'flex', flexDirection: 'column', gap: '8px' }}>
                                <li><strong>Material Changes:</strong> We will email you at least 30 days before the effective date and update the "Last Updated" date at the top of this page.</li>
                                <li><strong>Minor Changes:</strong> We may post updates without individual notice (we recommend reviewing this page periodically).</li>
                            </ul>
                            <p style={{ marginBottom: '16px' }}>
                                <strong>Your Options:</strong>
                            </p>
                            <ul style={{ listStyle: 'disc', paddingLeft: '24px', marginBottom: '24px', display: 'flex', flexDirection: 'column', gap: '8px' }}>
                                <li>If you do not agree to the updated Terms, you may cancel your subscription before the effective date (no penalty).</li>
                                <li>Continued use of the Service after the effective date constitutes acceptance of the new Terms.</li>
                            </ul>
                        </section>

                        {/* Section 15: General Provisions */}
                        <section id="section-15" style={{ marginBottom: '48px' }}>
                            <h2 style={{ fontSize: '1.75rem', color: 'var(--text-color)', marginBottom: '24px' }}>15. General Provisions</h2>

                            <h3 style={{ fontSize: '1.25rem', color: 'var(--text-color)', marginTop: '32px', marginBottom: '16px' }}>15.1 Entire Agreement</h3>
                            <p style={{ marginBottom: '16px' }}>
                                These Terms, together with our <Link to="/privacy" style={{ color: 'var(--primary-color)' }}>Privacy Policy</Link> and any DPA you execute, constitute the entire agreement between you and Settro regarding the Service and supersede all prior agreements, understandings, and communications (written or oral).
                            </p>

                            <h3 style={{ fontSize: '1.25rem', color: 'var(--text-color)', marginTop: '32px', marginBottom: '16px' }}>15.2 Severability</h3>
                            <p style={{ marginBottom: '16px' }}>
                                If any provision of these Terms is found to be invalid, illegal, or unenforceable by a court of competent jurisdiction, the remaining provisions will remain in full force and effect, and the invalid provision will be modified to the minimum extent necessary to make it enforceable.
                            </p>

                            <h3 style={{ fontSize: '1.25rem', color: 'var(--text-color)', marginTop: '32px', marginBottom: '16px' }}>15.3 Waiver</h3>
                            <p style={{ marginBottom: '16px' }}>
                                Our failure to enforce any right or provision of these Terms does not constitute a waiver of that right or provision. Any waiver must be in writing and signed by an authorized representative of Settro.
                            </p>

                            <h3 style={{ fontSize: '1.25rem', color: 'var(--text-color)', marginTop: '32px', marginBottom: '16px' }}>15.4 Assignment</h3>
                            <p style={{ marginBottom: '16px' }}>
                                <strong>You may not assign or transfer these Terms</strong> (or your account) to any third party without our prior written consent. We may assign these Terms (e.g., in connection with a merger, acquisition, or sale of assets) without your consent, provided the assignee agrees to honor these Terms.
                            </p>

                            <h3 style={{ fontSize: '1.25rem', color: 'var(--text-color)', marginTop: '32px', marginBottom: '16px' }}>15.5 Force Majeure</h3>
                            <p style={{ marginBottom: '16px' }}>
                                We are not liable for any failure or delay in performance caused by events beyond our reasonable control, including but not limited to: acts of God, natural disasters, war, terrorism, riots, labor disputes, government actions, cyberattacks, carrier or platform outages, or utility failures.
                            </p>

                            <h3 style={{ fontSize: '1.25rem', color: 'var(--text-color)', marginTop: '32px', marginBottom: '16px' }}>15.6 Survival</h3>
                            <p style={{ marginBottom: '16px' }}>
                                The following sections survive termination of these Terms: Section 5 (Fees), Section 7 (Data Privacy), Section 8 (IP), Section 10 (Disclaimers), Section 11 (Limitation of Liability), Section 12 (Indemnification), Section 13 (Governing Law), and Section 15 (General Provisions).
                            </p>

                            <h3 style={{ fontSize: '1.25rem', color: 'var(--text-color)', marginTop: '32px', marginBottom: '16px' }}>15.7 Headings & Interpretation</h3>
                            <p>
                                Section headings are for convenience only and do not affect interpretation. "Including" means "including without limitation." "You" includes your employees, agents, and authorized users.
                            </p>
                        </section>

                        {/* Section 16: Contact Information */}
                        <section id="section-16" style={{ marginBottom: '48px' }}>
                            <h2 style={{ fontSize: '1.75rem', color: 'var(--text-color)', marginBottom: '24px' }}>16. Contact Information</h2>
                            <p style={{ marginBottom: '24px' }}>
                                For questions, concerns, or notices regarding these Terms, please contact us at:
                            </p>
                            <div style={{ background: 'var(--glass-bg)', borderRadius: '12px', padding: '24px', border: '1px solid var(--glass-border)' }}>
                                <p><strong>Settro Technologies Inc.</strong></p>
                                <p>180 Heatherstone Lane</p>
                                <p>Rochester, New York 14618</p>
                                <br />
                                <p><strong>Email:</strong> support@settro.net</p>
                                <p><strong>Privacy:</strong> privacy@settro.net</p>
                                <p><strong>Phone:</strong> (585) 434-5533</p>
                            </div>
                            <p style={{ marginTop: '24px', fontSize: '0.9rem', color: 'var(--text-muted)' }}>
                                <strong>Effective Date:</strong> February 26, 2026
                            </p>
                        </section>

                        {/* Appendix A: Restaurant SOP */}
                        <section id="appendix-a" style={{ marginTop: '48px', paddingTop: '32px', borderTop: '1px solid var(--glass-border)' }}>
                            <h2 style={{ fontSize: '1.75rem', color: 'var(--text-color)', marginBottom: '24px' }}>Appendix A: Restaurant Best Practices (SOP)</h2>
                            <p style={{ fontStyle: 'italic', marginBottom: '24px', color: 'var(--text-muted)' }}>
                                (Optional reference guide—not legally binding, but strongly recommended for smooth operations)
                            </p>

                            <div style={{ display: 'flex', flexDirection: 'column', gap: '32px' }}>
                                <div>
                                    <h3 style={{ fontSize: '1.25rem', color: 'var(--text-color)', marginBottom: '16px' }}>1. Onboarding Checklist</h3>
                                    <ul style={{ listStyle: 'disc', paddingLeft: '24px', display: 'flex', flexDirection: 'column', gap: '8px' }}>
                                        <li>Provide business info for A2P 10DLC registration (within 3-5 business days of signup).</li>
                                        <li>Upload your full menu with accurate descriptions, prices, and allergen info.</li>
                                        <li>Configure business hours, order lead times (e.g., "30 min minimum"), and closure days.</li>
                                        <li>Test the AI with sample orders (use your own phone number or staff numbers).</li>
                                        <li>Add staff phone numbers or email addresses for order notifications.</li>
                                        <li>Post SMS consent language on your website, social media, and in-store signage (see Privacy Policy for template).</li>
                                    </ul>
                                </div>

                                <div>
                                    <h3 style={{ fontSize: '1.25rem', color: 'var(--text-color)', marginBottom: '16px' }}>2. Daily Operations</h3>
                                    <ul style={{ listStyle: 'disc', paddingLeft: '24px', display: 'flex', flexDirection: 'column', gap: '8px' }}>
                                        <li><strong>Monitor Incoming Orders:</strong> Check your dashboard or staff notifications every 15-30 minutes during business hours.</li>
                                        <li><strong>Review Orders:</strong> Always verify AI-interpreted orders before preparation (especially complex or high-value orders).</li>
                                        <li><strong>Respond to Edge Cases:</strong> If the AI hands off a conversation (e.g., "speak to manager" request), respond promptly via the dashboard or have a staff member call the customer.</li>
                                        <li><strong>Update Availability:</strong> If you run out of an item, mark it "sold out" in the dashboard immediately to prevent orders.</li>
                                        <li><strong>Close Orders During Off-Hours:</strong> Enable "auto-reply with hours" mode to inform customers when you're closed.</li>
                                    </ul>
                                </div>

                                <div>
                                    <h3 style={{ fontSize: '1.25rem', color: 'var(--text-color)', marginBottom: '16px' }}>3. Consent & Opt-Out Management</h3>
                                    <ul style={{ listStyle: 'disc', paddingLeft: '24px', display: 'flex', flexDirection: 'column', gap: '8px' }}>
                                        <li><strong>Collect Opt-Ins:</strong> Use website checkboxes, in-store tablets, or verbal confirmations ("Can we text you updates?").</li>
                                        <li><strong>Honor Opt-Out Requests:</strong> Our system auto-processes BYE and STOP-family keywords, but if a customer asks to opt out via phone or email, manually unsubscribe them in the dashboard.</li>
                                        <li><strong>Segment Lists:</strong> Keep separate lists for transactional (order updates) vs. promotional (specials, events) messages. Only send promos to those who opted in for marketing.</li>
                                        <li><strong>Document Consent:</strong> Save website form submissions, sign-up sheets, or call logs as proof of consent (in case of complaints).</li>
                                    </ul>
                                </div>

                                <div>
                                    <h3 style={{ fontSize: '1.25rem', color: 'var(--text-color)', marginBottom: '16px' }}>4. Menu & Content Maintenance</h3>
                                    <ul style={{ listStyle: 'disc', paddingLeft: '24px', display: 'flex', flexDirection: 'column', gap: '8px' }}>
                                        <li><strong>Update Weekly:</strong> Review and update your menu at least once per week (or whenever prices/items change).</li>
                                        <li><strong>Use Clear Names:</strong> Avoid abbreviations or slang that the AI may not understand (e.g., "Chz Brg" → "Cheeseburger").</li>
                                        <li><strong>Include Modifiers:</strong> List all customization options (e.g., "Add bacon +$2, No onions, Gluten-free bun +$1").</li>
                                        <li><strong>Allergen & Dietary Info:</strong> Tag items as vegetarian, vegan, gluten-free, nut-free, etc., so customers can filter.</li>
                                        <li><strong>Photos Help:</strong> Upload high-quality photos for popular items (improves customer confidence and order accuracy).</li>
                                    </ul>
                                </div>

                                <div>
                                    <h3 style={{ fontSize: '1.25rem', color: 'var(--text-color)', marginBottom: '16px' }}>5. Compliance & Security</h3>
                                    <ul style={{ listStyle: 'disc', paddingLeft: '24px', display: 'flex', flexDirection: 'column', gap: '8px' }}>
                                        <li><strong>Annual A2P Review:</strong> Confirm your business info is current at least once per year (or when you change name, address, or ownership).</li>
                                        <li><strong>Staff Training:</strong> Ensure all staff who access the dashboard understand consent rules, data privacy, and order review procedures.</li>
                                        <li><strong>Secure Logins:</strong> Use strong passwords and enable two-factor authentication (if available). Do not share login credentials.</li>
                                        <li><strong>Privacy Notice:</strong> Keep your restaurant's privacy policy up-to-date and mention Settro as a service provider.</li>
                                        <li><strong>Incident Reporting:</strong> If you suspect a security breach, unauthorized access, or data leak, contact support@settro.net immediately.</li>
                                    </ul>
                                </div>

                                <div>
                                    <h3 style={{ fontSize: '1.25rem', color: 'var(--text-color)', marginBottom: '16px' }}>6. Troubleshooting Common Issues</h3>
                                    <ul style={{ listStyle: 'disc', paddingLeft: '24px', display: 'flex', flexDirection: 'column', gap: '8px' }}>
                                        <li><strong>AI Misunderstood Order:</strong> Review the conversation in the dashboard. If it's a recurring issue, contact support to refine the AI's training for your menu.</li>
                                        <li><strong>Message Not Delivered:</strong> Check if the customer's number is valid (no typos), they have SMS enabled, and they haven't blocked your number. Retry or call them directly.</li>
                                        <li><strong>Customer Says "I Didn't Opt In":</strong> Review your consent log in the dashboard. If you can't confirm consent, apologize and remove them from your list immediately.</li>
                                        <li><strong>High Opt-Out Rate:</strong> Review your messaging frequency and content. Are you sending too many promos? Ensure you're only texting those who opted in for marketing.</li>
                                        <li><strong>Carrier Flagged Your Number:</strong> This usually means spam reports or opt-out compliance violations. Contact support ASAP—we'll help you resolve it with the carrier.</li>
                                    </ul>
                                </div>

                                <div>
                                    <h3 style={{ fontSize: '1.25rem', color: 'var(--text-color)', marginBottom: '16px' }}>7. Performance Optimization Tips</h3>
                                    <ul style={{ listStyle: 'disc', paddingLeft: '24px', display: 'flex', flexDirection: 'column', gap: '8px' }}>

                                        <li><strong>Use Auto-Upsells Sparingly:</strong> Don't overwhelm customers—limit upsell offers to 1 per order.</li>
                                        <li><strong>Track Metrics:</strong> Review your dashboard weekly—look at order volume, response time, and customer satisfaction ratings.</li>
                                        <li><strong>Promote Your Number:</strong> Display your Settro text line prominently on your website, Google listing, social media, and in-store signage.</li>
                                        <li><strong>Request Reviews Post-Order:</strong> Send a review request 1-2 hours after pickup/delivery (not immediately—give them time to eat!).</li>
                                    </ul>
                                </div>
                            </div>

                            <p style={{ fontStyle: 'italic', marginTop: '32px', color: 'var(--text-muted)' }}>
                                For additional help, contact support@settro.net or visit our Knowledge Base at help.settro.net.
                            </p>
                        </section>

                    </div>
                </div>
            </div>
        </div>
    );
}
