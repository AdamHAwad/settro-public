import { useEffect } from 'react';
import { Link } from 'react-router-dom';
import SeoHead from '../seo/SeoHead';
import { ROUTE_SEO } from '../seo/routeSeo';

export default function PrivacyPolicy() {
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
            <SeoHead config={ROUTE_SEO.privacy} />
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
                    <h1 style={{ fontSize: '3rem', marginBottom: '16px', background: 'linear-gradient(180deg, var(--heading-gradient-start), var(--heading-gradient-end))', WebkitBackgroundClip: 'text', WebkitTextFillColor: 'transparent' }}>Privacy Policy</h1>
                    <p className="text-muted" style={{ marginBottom: '48px' }}>Last Updated: February 26, 2026</p>

                    {/* TL;DR Summary Box */}
                    <div style={{
                        background: 'var(--pricing-glow)',
                        border: '1px solid rgba(var(--primary-color-rgb, 59, 130, 246), 0.2)',
                        borderRadius: '16px',
                        padding: '32px',
                        marginBottom: '48px'
                    }}>
                        <h2 style={{ fontSize: '1.25rem', color: 'var(--primary-color)', marginBottom: '16px' }}>TL;DR — Quick Summary</h2>
                        <ul style={{ listStyle: 'disc', paddingLeft: '24px', display: 'flex', flexDirection: 'column', gap: '12px', color: 'var(--text-muted)' }}>
                            <li>Settro is a B2B SaaS for restaurants. We provide text-to-order AI via SMS, Facebook Messenger, and Instagram Direct Messages.</li>
                            <li>We collect restaurant business info and end-customer data (name, phone, order details, consent logs).</li>
                            <li>Customers can opt out anytime by replying BYE, STOP, UNSUBSCRIBE, CANCEL, END, or QUIT. We require explicit consent before promotional SMS.</li>
                            <li>We use your data to provide messaging services, handle orders, send notifications, and ensure compliance.</li>
                            <li>We share data only with service providers (Stripe, Meta, SMS carrier, hosting) — we never sell your data.</li>
                            <li>Data is stored in the US with encryption and security controls. You can request access or deletion anytime.</li>
                            <li>Service intended for US businesses. Not directed to children under 13.</li>
                            <li>Contact us at privacy@settro.net for any privacy questions or data requests.</li>
                        </ul>
                    </div>

                    {/* Table of Contents */}
                    <div style={{ background: 'var(--glass-bg)', borderRadius: '16px', padding: '32px', marginBottom: '48px', border: '1px solid var(--glass-border)' }}>
                        <h2 style={{ fontSize: '1.25rem', color: 'var(--text-color)', marginBottom: '16px' }}>Table of Contents</h2>
                        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(250px, 1fr))', gap: '12px', fontSize: '0.9rem' }}>
                            <a href="#who-we-are" style={{ color: 'var(--primary-color)', textDecoration: 'none' }}>1. Who We Are & Scope</a>
                            <a href="#what-we-collect" style={{ color: 'var(--primary-color)', textDecoration: 'none' }}>2. What We Collect</a>
                            <a href="#why-we-use-it" style={{ color: 'var(--primary-color)', textDecoration: 'none' }}>3. Why We Use It</a>
                            <a href="#messaging-consent" style={{ color: 'var(--primary-color)', textDecoration: 'none' }}>4. Messaging & Consent</a>
                            <a href="#sharing" style={{ color: 'var(--primary-color)', textDecoration: 'none' }}>5. Sharing / Processors</a>
                            <a href="#data-retention" style={{ color: 'var(--primary-color)', textDecoration: 'none' }}>6. Data Retention</a>
                            <a href="#security" style={{ color: 'var(--primary-color)', textDecoration: 'none' }}>7. Security</a>
                            <a href="#your-rights" style={{ color: 'var(--primary-color)', textDecoration: 'none' }}>8. Your Choices & Rights</a>
                            <a href="#international" style={{ color: 'var(--primary-color)', textDecoration: 'none' }}>9. International</a>
                            <a href="#children" style={{ color: 'var(--primary-color)', textDecoration: 'none' }}>10. Children</a>
                            <a href="#contact" style={{ color: 'var(--primary-color)', textDecoration: 'none' }}>11. Contact</a>
                            <a href="#updates" style={{ color: 'var(--primary-color)', textDecoration: 'none' }}>12. Updates</a>
                        </div>
                    </div>

                    <div className="prose" style={{ color: 'var(--text-muted)', lineHeight: 1.8 }}>
                        <section id="who-we-are" style={{ marginBottom: '48px' }}>
                            <h2 style={{ fontSize: '1.75rem', color: 'var(--text-color)', marginBottom: '24px' }}>1. Who We Are & Scope</h2>
                            <p style={{ marginBottom: '16px' }}>
                                Settro Technologies Inc., doing business as Settro ("Settro," "we," "us," or "our"), provides B2B SaaS services to restaurants.
                                This Privacy Policy applies to our website, application platform, and the restaurant sub-accounts we operate
                                on behalf of our clients.
                            </p>
                            <p style={{ marginBottom: '16px' }}>
                                Our service enables restaurants to take orders via SMS, Facebook Messenger, and Instagram Direct Messages; capture
                                missed calls with automated text responses; notify staff; and request Google reviews — all powered by AI.
                            </p>
                            <p style={{ marginBottom: '16px' }}>
                                Certain features require third-party platform approval, account configuration, and ongoing compliance status.
                            </p>
                            <p>
                                By using our Service, you acknowledge that you have read and understood this Privacy Policy. If you do not
                                agree, please do not use the Service.
                            </p>
                        </section>

                        <section id="what-we-collect" style={{ marginBottom: '48px' }}>
                            <h2 style={{ fontSize: '1.75rem', color: 'var(--text-color)', marginBottom: '24px' }}>2. What We Collect</h2>

                            <h3 style={{ fontSize: '1.25rem', color: 'var(--text-color)', marginTop: '32px', marginBottom: '16px' }}>2.1 Restaurant Data (Our Business Customers)</h3>
                            <ul style={{ listStyle: 'disc', paddingLeft: '24px', marginBottom: '24px', display: 'flex', flexDirection: 'column', gap: '8px' }}>
                                <li><strong>Business Contact Info:</strong> Restaurant name, owner/manager name, email, phone number, business address, EIN/tax ID</li>
                                <li><strong>Account Credentials:</strong> Email, password (hashed), OAuth tokens for Facebook/Instagram (encrypted)</li>
                                <li><strong>Billing Info:</strong> Payment details processed via Stripe (we do not store full card numbers)</li>
                                <li><strong>Configuration Data:</strong> Menu items, pricing, staff contact info, notification preferences, brand voice settings</li>
                            </ul>

                            <h3 style={{ fontSize: '1.25rem', color: 'var(--text-color)', marginTop: '32px', marginBottom: '16px' }}>2.2 End-Customer Data (Restaurant Patrons)</h3>
                            <p style={{ marginBottom: '16px' }}>When patrons interact with restaurants via our Service, we collect:</p>
                            <ul style={{ listStyle: 'disc', paddingLeft: '24px', marginBottom: '24px', display: 'flex', flexDirection: 'column', gap: '8px' }}>
                                <li><strong>Identity Info:</strong> Name, phone number (for SMS), Instagram username (for DM), Facebook or Instagram user ID (where applicable)</li>
                                <li><strong>Message Content:</strong> Order details, special requests, dietary restrictions/allergies, conversation history</li>
                                <li><strong>Preferences:</strong> Past orders, favorite items, modifiers (e.g., "extra cheese"), delivery/pickup preferences</li>
                                <li><strong>Consent Status:</strong> Opt-in/opt-out logs, timestamps, device/IP address at consent capture, and affirmative opt-in action records</li>
                                <li><strong>Metadata:</strong> Message timestamps, delivery status, carrier results, read receipts</li>
                            </ul>

                            <h3 style={{ fontSize: '1.25rem', color: 'var(--text-color)', marginTop: '32px', marginBottom: '16px' }}>2.3 Support & Analytics Data</h3>
                            <ul style={{ listStyle: 'disc', paddingLeft: '24px', marginBottom: '24px', display: 'flex', flexDirection: 'column', gap: '8px' }}>
                                <li>Error logs, debugging info, delivery results (success/failure codes)</li>
                                <li>Opt-out rates, response times, message throughput</li>
                                <li>Usage analytics to improve deliverability and service quality</li>
                            </ul>

                            <h3 style={{ fontSize: '1.25rem', color: 'var(--text-color)', marginTop: '32px', marginBottom: '16px' }}>2.4 Cookies & Website Data (Optional)</h3>
                            <p>
                                Our marketing website may use cookies and analytics SDKs. These are not used to profile end-customers
                                (restaurant patrons) — only to understand marketing site performance.
                            </p>
                        </section>

                        <section id="why-we-use-it" style={{ marginBottom: '48px' }}>
                            <h2 style={{ fontSize: '1.75rem', color: 'var(--text-color)', marginBottom: '24px' }}>3. Why We Use It (Lawful Bases / Purposes)</h2>
                            <p style={{ marginBottom: '16px' }}>We use the collected information for:</p>
                            <ul style={{ listStyle: 'disc', paddingLeft: '24px', marginBottom: '24px', display: 'flex', flexDirection: 'column', gap: '8px' }}>
                                <li><strong>Service Provision:</strong> Process and route messages; capture orders; coordinate staff notifications; trigger review requests</li>
                                <li><strong>Consent Management:</strong> Store opt-in/opt-out evidence; enforce BYE/STOP/HELP compliance; maintain A2P 10DLC registration</li>
                                <li><strong>Fraud & Abuse Prevention:</strong> Detect spam, block malicious actors, monitor compliance with messaging rules</li>
                                <li><strong>Analytics & Improvement:</strong> Track delivery rates, identify bottlenecks, improve AI response quality</li>
                                <li><strong>Customer Support:</strong> Investigate issues, respond to inquiries, export conversation histories upon request</li>
                                <li><strong>Billing:</strong> Process subscription payments via Stripe; generate invoices</li>
                                <li><strong>Legal Obligations:</strong> Comply with TCPA, CTIA guidelines, carrier requirements, tax laws</li>
                            </ul>
                            <p style={{ marginTop: '16px' }}>
                                <strong>Lawful Bases (GDPR):</strong> Contract performance, consent, legitimate interests (fraud prevention,
                                service improvement), legal obligations.
                            </p>
                        </section>

                        <section id="messaging-consent" style={{ marginBottom: '48px' }}>
                            <h2 style={{ fontSize: '1.75rem', color: 'var(--text-color)', marginBottom: '24px' }}>4. Messaging & Consent (TCPA/A2P Friendly)</h2>

                            <h3 style={{ fontSize: '1.25rem', color: 'var(--text-color)', marginTop: '32px', marginBottom: '16px' }}>4.1 Consent Requirements</h3>
                            <p style={{ marginBottom: '16px' }}>
                                Restaurants using our Service must obtain appropriate consent from patrons before sending messages.
                                We require explicit customer consent before promotional SMS and store consent evidence (including opt-in source and timestamp).
                            </p>
                            <p style={{ marginBottom: '16px' }}>
                                We log consent evidence including: form submission timestamps, checkbox status, IP address, device info,
                                and affirmative opt-in action records.
                            </p>

                            <h3 style={{ fontSize: '1.25rem', color: 'var(--text-color)', marginTop: '32px', marginBottom: '16px' }}>4.2 BYE / STOP / HELP Commands</h3>
                            <p style={{ marginBottom: '16px' }}>
                                Patrons can reply <strong>BYE</strong> to cancel. They can also reply <strong>STOP</strong>, <strong>UNSUBSCRIBE</strong>,
                                <strong>CANCEL</strong>, <strong>END</strong>, or <strong>QUIT</strong> to opt out of messages. We automatically process
                                opt-outs and will not send further promotional texts. Reply <strong>HELP</strong> for support information.
                            </p>
                            <p style={{ marginBottom: '16px' }}>
                                Message & data rates may apply. Message frequency varies based on order activity.
                            </p>

                            <h3 style={{ fontSize: '1.25rem', color: 'var(--text-color)', marginTop: '32px', marginBottom: '16px' }}>4.3 Transactional vs. Promotional</h3>
                            <p style={{ marginBottom: '16px' }}>We distinguish between:</p>
                            <ul style={{ listStyle: 'disc', paddingLeft: '24px', marginBottom: '24px', display: 'flex', flexDirection: 'column', gap: '8px' }}>
                                <li><strong>Transactional:</strong> Order confirmations, receipts, ETAs, pickup/delivery notifications (no opt-out required by law, but we honor BYE and STOP-family requests)</li>
                                <li><strong>Promotional:</strong> Special offers, discounts, "reorder last time?" suggestions (requires explicit opt-in)</li>
                            </ul>
                            <p style={{ marginBottom: '16px' }}>
                                Restaurants may configure separate opt-ins for promotional vs. transactional messaging.
                            </p>

                            <h3 style={{ fontSize: '1.25rem', color: 'var(--text-color)', marginTop: '32px', marginBottom: '16px' }}>4.4 A2P 10DLC Registration</h3>
                            <p style={{ marginBottom: '16px' }}>
                                We handle A2P (Application-to-Person) 10DLC registration on a per-client basis, working with restaurants to register their brands and campaigns using the business information they provide. You are responsible for providing accurate and up-to-date business details to ensure successful registration.
                                This ensures reliable SMS delivery and compliance with carrier policies.
                            </p>

                            <div style={{ background: 'rgba(234, 179, 8, 0.1)', border: '1px solid rgba(234, 179, 8, 0.2)', borderRadius: '12px', padding: '24px', marginTop: '32px' }}>
                                <h4 style={{ color: '#facc15', fontWeight: 600, marginBottom: '8px' }}>SMS Disclosure (Reusable on Forms/Footers)</h4>
                                <p style={{ fontSize: '0.9rem' }}>
                                    "By providing your number and opting in, you agree to receive texts from [Restaurant]. Message & data
                                    rates may apply. Message frequency varies. Reply BYE to cancel. You can also reply STOP, UNSUBSCRIBE, CANCEL, END, or QUIT to opt out. Reply HELP for support."
                                </p>
                            </div>
                        </section>

                        <section id="sharing" style={{ marginBottom: '48px' }}>
                            <h2 style={{ fontSize: '1.75rem', color: 'var(--text-color)', marginBottom: '24px' }}>5. Sharing / Processors</h2>
                            <p style={{ marginBottom: '16px' }}>
                                We share data only with subprocessors necessary to provide the Service. We do <strong>not sell</strong> personal
                                information or share it with ad-tech companies for targeted advertising.
                            </p>

                            <h3 style={{ fontSize: '1.25rem', color: 'var(--text-color)', marginTop: '32px', marginBottom: '16px' }}>5.1 Service Providers (Subprocessors)</h3>
                            <div style={{ overflowX: 'auto' }}>
                                <table style={{ width: '100%', borderCollapse: 'collapse', marginTop: '16px', border: '1px solid var(--glass-border)' }}>
                                    <thead style={{ background: 'var(--input-bg)' }}>
                                        <tr>
                                            <th style={{ border: '1px solid var(--glass-border)', padding: '12px', textAlign: 'left', color: 'var(--text-color)' }}>Provider</th>
                                            <th style={{ border: '1px solid var(--glass-border)', padding: '12px', textAlign: 'left', color: 'var(--text-color)' }}>Purpose</th>
                                        </tr>
                                    </thead>
                                    <tbody>
                                        <tr>
                                            <td style={{ border: '1px solid var(--glass-border)', padding: '12px' }}>Stripe</td>
                                            <td style={{ border: '1px solid var(--glass-border)', padding: '12px' }}>Payment processing, billing</td>
                                        </tr>
                                        <tr>
                                            <td style={{ border: '1px solid var(--glass-border)', padding: '12px' }}>Meta (Facebook & Instagram)</td>
                                            <td style={{ border: '1px solid var(--glass-border)', padding: '12px' }}>Messenger/Instagram messaging APIs</td>
                                        </tr>
                                        <tr>
                                            <td style={{ border: '1px solid var(--glass-border)', padding: '12px' }}>Twilio</td>
                                            <td style={{ border: '1px solid var(--glass-border)', padding: '12px' }}>SMS delivery, phone number provisioning, carrier routing</td>
                                        </tr>
                                        <tr>
                                            <td style={{ border: '1px solid var(--glass-border)', padding: '12px' }}>GoDaddy</td>
                                            <td style={{ border: '1px solid var(--glass-border)', padding: '12px' }}>Transactional emails, notifications</td>
                                        </tr>
                                    </tbody>
                                </table>
                            </div>

                            <h3 style={{ fontSize: '1.25rem', color: 'var(--text-color)', marginTop: '32px', marginBottom: '16px' }}>5.2 Legal Disclosures</h3>
                            <p style={{ marginBottom: '16px' }}>We may disclose information when required by law, such as:</p>
                            <ul style={{ listStyle: 'disc', paddingLeft: '24px', marginBottom: '24px', display: 'flex', flexDirection: 'column', gap: '8px' }}>
                                <li>Court orders, subpoenas, or legal process</li>
                                <li>Requests from law enforcement or regulatory authorities</li>
                                <li>Protection of our rights, property, or safety, or that of others</li>
                                <li>Investigation of fraud, security incidents, or TCPA violations</li>
                            </ul>
                        </section>

                        <section id="data-retention" style={{ marginBottom: '48px' }}>
                            <h2 style={{ fontSize: '1.75rem', color: 'var(--text-color)', marginBottom: '24px' }}>6. Data Retention</h2>

                            <h3 style={{ fontSize: '1.25rem', color: 'var(--text-color)', marginTop: '32px', marginBottom: '16px' }}>6.1 Patron Conversation Data</h3>
                            <p style={{ marginBottom: '16px' }}>
                                We retain patron conversation data (messages, orders, consent logs) to support compliance audits, quality
                                assurance, and customer support. Data may be retained as long as necessary for these purposes or as required
                                by law, and is anonymized or deleted when no longer needed.
                            </p>

                            <h3 style={{ fontSize: '1.25rem', color: 'var(--text-color)', marginTop: '32px', marginBottom: '16px' }}>6.2 Aggregate Stats</h3>
                            <p style={{ marginBottom: '16px' }}>
                                Aggregated, de-identified statistics (e.g., order volume, opt-out rates) may be retained longer for
                                analytics and reporting.
                            </p>

                            <h3 style={{ fontSize: '1.25rem', color: 'var(--text-color)', marginTop: '32px', marginBottom: '16px' }}>6.3 Data Deletion Requests</h3>
                            <p style={{ marginBottom: '16px' }}>
                                Patrons may request deletion of their data via the restaurant or by contacting privacy@settro.net.
                                We will delete data within 30 days unless retention is required by law.
                            </p>
                            <p style={{ marginBottom: '16px' }}>
                                <strong>Meta Data Deletion Requests:</strong> If you submit a deletion request through Facebook or Instagram, we process it through our designated deletion callback workflow and provide a request confirmation code.
                            </p>
                        </section>

                        <section id="security" style={{ marginBottom: '48px' }}>
                            <h2 style={{ fontSize: '1.75rem', color: 'var(--text-color)', marginBottom: '24px' }}>7. Security</h2>
                            <p style={{ marginBottom: '16px' }}>We implement reasonable technical and organizational measures to protect your information:</p>
                            <ul style={{ listStyle: 'disc', paddingLeft: '24px', marginBottom: '24px', display: 'flex', flexDirection: 'column', gap: '8px' }}>
                                <li><strong>Encryption in Transit:</strong> TLS/SSL for all data transmission</li>
                                <li><strong>Encryption at Rest:</strong> Sensitive data (passwords, OAuth tokens) encrypted in database</li>
                                <li><strong>Access Controls:</strong> Least-privilege access, role-based permissions, multi-factor authentication for admin accounts</li>
                                <li><strong>Monitoring:</strong> Automated alerts for suspicious activity, security log reviews</li>
                                <li><strong>Incident Response:</strong> Documented procedures for data breach notification and remediation</li>
                            </ul>
                            <p style={{ marginTop: '16px' }}>
                                <strong>Note:</strong> No security system is 100% secure. While we take reasonable precautions, we cannot
                                guarantee absolute security.
                            </p>
                        </section>

                        <section id="your-rights" style={{ marginBottom: '48px' }}>
                            <h2 style={{ fontSize: '1.75rem', color: 'var(--text-color)', marginBottom: '24px' }}>8. Your Choices & Rights</h2>

                            <h3 style={{ fontSize: '1.25rem', color: 'var(--text-color)', marginTop: '32px', marginBottom: '16px' }}>8.1 Opt-Out via BYE / STOP</h3>
                            <p style={{ marginBottom: '16px' }}>
                                Reply <strong>BYE</strong> to cancel. You can also reply <strong>STOP</strong>, <strong>UNSUBSCRIBE</strong>,
                                <strong>CANCEL</strong>, <strong>END</strong>, or <strong>QUIT</strong> to immediately opt out. We will confirm your opt-out and cease
                                promotional messaging.
                            </p>

                            <h3 style={{ fontSize: '1.25rem', color: 'var(--text-color)', marginTop: '32px', marginBottom: '16px' }}>8.2 Data Access & Portability</h3>
                            <p style={{ marginBottom: '16px' }}>
                                You may request a copy of your personal information in a machine-readable format (e.g., JSON, CSV).
                            </p>

                            <h3 style={{ fontSize: '1.25rem', color: 'var(--text-color)', marginTop: '32px', marginBottom: '16px' }}>8.3 Data Correction</h3>
                            <p style={{ marginBottom: '16px' }}>
                                You may update or correct your information by contacting the restaurant or us directly.
                            </p>

                            <h3 style={{ fontSize: '1.25rem', color: 'var(--text-color)', marginTop: '32px', marginBottom: '16px' }}>8.4 Data Deletion</h3>
                            <p style={{ marginBottom: '16px' }}>
                                You may request deletion of your data, subject to exceptions (legal holds, fraud prevention). Contact
                                privacy@settro.net with "Data Deletion Request" in the subject line.
                            </p>

                            <h3 style={{ fontSize: '1.25rem', color: 'var(--text-color)', marginTop: '32px', marginBottom: '16px' }}>8.5 California/CPRA Rights</h3>
                            <p style={{ marginBottom: '16px' }}>California residents have additional rights:</p>
                            <ul style={{ listStyle: 'disc', paddingLeft: '24px', marginBottom: '24px', display: 'flex', flexDirection: 'column', gap: '8px' }}>
                                <li><strong>Right to Know:</strong> Request categories of data collected, sources, purposes, and third parties</li>
                                <li><strong>Right to Delete:</strong> Request deletion (with exceptions)</li>
                                <li><strong>Right to Opt-Out of Sale/Sharing:</strong> We do not sell or share personal information for cross-context behavioral advertising</li>
                                <li><strong>No Discrimination:</strong> We will not discriminate for exercising your rights</li>
                            </ul>
                            <p style={{ marginBottom: '16px' }}>
                                <strong>Sensitive Data:</strong> We do not use or disclose sensitive personal information (defined by CPRA)
                                beyond what's necessary for the Service.
                            </p>

                            <h3 style={{ fontSize: '1.25rem', color: 'var(--text-color)', marginTop: '32px', marginBottom: '16px' }}>8.6 GDPR Rights (EEA Residents)</h3>
                            <p style={{ marginBottom: '16px' }}>If you are in the European Economic Area, you have rights to access, rectify, erase, restrict processing,
                                object, and data portability. Contact privacy@settro.net to exercise these rights.
                            </p>

                            <h3 style={{ fontSize: '1.25rem', color: 'var(--text-color)', marginTop: '32px', marginBottom: '16px' }}>8.7 Response Time</h3>
                            <p style={{ marginBottom: '16px' }}>We will respond to requests within 30 days (or as required by applicable law).</p>
                        </section>

                        <section id="international" style={{ marginBottom: '48px' }}>
                            <h2 style={{ fontSize: '1.75rem', color: 'var(--text-color)', marginBottom: '24px' }}>9. International</h2>
                            <p style={{ marginBottom: '16px' }}>
                                The Service is intended for US businesses and their customers. Data may be processed and stored in the
                                United States or other jurisdictions where our service providers operate.
                            </p>
                            <p style={{ marginBottom: '16px' }}>
                                If data is transferred internationally, we use standard safeguards (Standard Contractual Clauses,
                                adequacy decisions, or equivalent mechanisms).
                            </p>
                            <p style={{ marginBottom: '16px' }}>
                                <strong>Not Intended for EU Consumers:</strong> Our Service is designed for US restaurant patrons. If you
                                are an EU resident, please be aware data may be transferred to the US.
                            </p>
                        </section>

                        <section id="children" style={{ marginBottom: '48px' }}>
                            <h2 style={{ fontSize: '1.75rem', color: 'var(--text-color)', marginBottom: '24px' }}>10. Children</h2>
                            <p style={{ marginBottom: '16px' }}>
                                The Service is not directed to children under 13 years of age. We do not knowingly collect personal
                                information from children under 13.
                            </p>
                            <p style={{ marginBottom: '16px' }}>
                                If we learn we have collected information from a child under 13, we will promptly delete it. If you believe
                                we have collected such data, contact privacy@settro.net.
                            </p>
                        </section>

                        <section id="contact" style={{ marginBottom: '48px' }}>
                            <h2 style={{ fontSize: '1.75rem', color: 'var(--text-color)', marginBottom: '24px' }}>11. Contact</h2>
                            <p style={{ marginBottom: '24px' }}>
                                For questions, concerns, or requests regarding this Privacy Policy or our data practices:
                            </p>
                            <div style={{ background: 'var(--glass-bg)', borderRadius: '12px', padding: '24px', border: '1px solid var(--glass-border)' }}>
                                <p><strong>Settro Technologies Inc.</strong></p>
                                <p>180 Heatherstone Lane</p>
                                <p>Rochester, New York 14618</p>
                                <br />
                                <p><strong>Email:</strong> privacy@settro.net</p>
                                <p><strong>Phone:</strong> (585) 434-5533</p>
                                <p><strong>General Support:</strong> support@settro.net</p>
                            </div>
                            <p style={{ marginTop: '24px' }}>
                                <strong>Data Subject Requests:</strong><br />
                                Email privacy@settro.net with "Privacy Request" in the subject line to exercise your rights (access,
                                deletion, correction, etc.).
                            </p>
                        </section>

                        <section id="updates" style={{ marginBottom: '48px' }}>
                            <h2 style={{ fontSize: '1.75rem', color: 'var(--text-color)', marginBottom: '24px' }}>12. Updates</h2>
                            <p style={{ marginBottom: '16px' }}>
                                We may update this Privacy Policy from time to time. When we make material changes, we will:
                            </p>
                            <ul style={{ listStyle: 'disc', paddingLeft: '24px', marginBottom: '24px', display: 'flex', flexDirection: 'column', gap: '8px' }}>
                                <li>Post the updated Privacy Policy with a new "Last Updated" date</li>
                                <li>Send email notification to registered restaurant accounts</li>
                                <li>Display a prominent notice on the Service</li>
                            </ul>
                            <p style={{ marginBottom: '16px' }}>
                                Material changes take effect 30 days after notification. Continued use after the effective date constitutes
                                acceptance.
                            </p>
                            <p style={{ marginBottom: '16px' }}>
                                <strong>Structured Data:</strong> dateModified: 2026-02-26
                            </p>
                        </section>

                        {/* Footer SMS Snippet */}
                        <div style={{ background: 'var(--glass-bg)', borderRadius: '12px', padding: '24px', marginTop: '32px', border: '1px solid var(--glass-border)' }}>
                            <h3 style={{ fontSize: '1.1rem', fontWeight: 600, color: 'var(--text-color)', marginBottom: '8px' }}>Footer SMS Compliance Line</h3>
                            <p style={{ fontSize: '0.9rem', color: 'var(--text-muted)' }}>
                                "Reply BYE to cancel. You can also reply STOP, UNSUBSCRIBE, CANCEL, END, or QUIT to opt out. Reply HELP for support. Msg & data rates may apply. Frequency varies."
                            </p>
                        </div>
                    </div>
                </div>
            </div>
        </div>
    );
}
