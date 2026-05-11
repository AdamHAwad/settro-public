import { Link } from 'react-router-dom';
import AppAttributionLink from './AppAttributionLink';
import { useTheme } from '../contexts/ThemeContext';
import logoWhite from '../assets/final-logo-white.svg';
import logoBlack from '../assets/final-logo-black.svg';

export default function Footer() {
    const { theme } = useTheme();
    const logo = theme === 'dark' ? logoWhite : logoBlack;

    return (
        <footer style={{
            borderTop: '1px solid var(--section-border)',
            padding: '80px 24px 40px',
            background: 'var(--footer-gradient)',
            position: 'relative',
            overflow: 'hidden'
        }}>
            {/* Background Glow */}
            <div className="bg-glow glow-purple" style={{ bottom: '-50%', left: '50%', transform: 'translateX(-50%)', width: '800px', height: '400px', opacity: 0.1 }}></div>

            <div className="container" style={{ position: 'relative', zIndex: 1 }}>
                <div className="footer-grid" style={{
                    display: 'grid',
                    gridTemplateColumns: 'repeat(auto-fit, minmax(200px, 1fr))',
                    gap: '48px',
                    marginBottom: '64px'
                }}>
                    {/* Brand Column */}
                    <div style={{ maxWidth: '300px' }}>
                        <div style={{
                            display: 'flex',
                            alignItems: 'center',
                            gap: '12px',
                            marginBottom: '24px'
                        }}>
                            <img src={logo} alt="Settro" style={{ height: '45px' }} />
                        </div>
                        <p className="text-muted" style={{ marginBottom: '24px' }}>
                            The restaurant AI platform for missed-call recovery, online and social ordering, promo reels, and re-engagement campaigns tied to direct-order growth.
                        </p>
                        <div style={{ display: 'flex', gap: '16px' }}>
                            <a href="https://instagram.com/settro_automation" target="_blank" rel="noopener noreferrer" style={{ color: 'var(--text-muted)', transition: 'color 0.2s' }} className="hover-text-white">
                                <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><rect x="2" y="2" width="20" height="20" rx="5" ry="5"></rect><path d="M16 11.37A4 4 0 1 1 12.63 8 4 4 0 0 1 16 11.37z"></path><line x1="17.5" y1="6.5" x2="17.51" y2="6.5"></line></svg>
                            </a>
                            <a href="mailto:support@settro.net" style={{ color: 'var(--text-muted)', transition: 'color 0.2s' }} className="hover-text-white">
                                <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M4 4h16c1.1 0 2 .9 2 2v12c0 1.1-.9 2-2 2H4c-1.1 0-2-.9-2-2V6c0-1.1.9-2 2-2z"></path><polyline points="22,6 12,13 2,6"></polyline></svg>
                            </a>
                        </div>
                    </div>

                    {/* Links Columns */}
                    <div>
                        <h4 style={{ color: 'var(--text-color)', fontWeight: 600, marginBottom: '24px' }}>Product</h4>
                        <ul style={{ listStyle: 'none', padding: 0, display: 'flex', flexDirection: 'column', gap: '16px' }}>
                            <li><a href="/#features" className="text-muted hover-text-white" style={{ textDecoration: 'none', transition: 'color 0.2s' }}>Features</a></li>
                            <li><a href="/#pricing" className="text-muted hover-text-white" style={{ textDecoration: 'none', transition: 'color 0.2s' }}>Pricing</a></li>
                            <li><a href="/#how-it-works" className="text-muted hover-text-white" style={{ textDecoration: 'none', transition: 'color 0.2s' }}>How it Works</a></li>

                        </ul>
                    </div>

                    <div>
                        <h4 style={{ color: 'var(--text-color)', fontWeight: 600, marginBottom: '24px' }}>Company</h4>
                        <ul style={{ listStyle: 'none', padding: 0, display: 'flex', flexDirection: 'column', gap: '16px' }}>
                            <li>
                                <AppAttributionLink
                                    targetHref="https://app.settro.net/demo-request"
                                    className="text-muted hover-text-white"
                                    style={{ textDecoration: 'none', transition: 'color 0.2s' }}
                                >
                                    Contact
                                </AppAttributionLink>
                            </li>
                            <li><Link to="/privacy" className="text-muted hover-text-white" style={{ textDecoration: 'none', transition: 'color 0.2s' }}>Privacy Policy</Link></li>
                            <li><Link to="/terms" className="text-muted hover-text-white" style={{ textDecoration: 'none', transition: 'color 0.2s' }}>Terms of Service</Link></li>
                        </ul>
                    </div>

                    <div>
                        <h4 style={{ color: 'var(--text-color)', fontWeight: 600, marginBottom: '24px' }}>Resources</h4>
                        <ul style={{ listStyle: 'none', padding: 0, display: 'flex', flexDirection: 'column', gap: '16px' }}>
                            <li><Link to="/calculator" className="text-muted hover-text-white" style={{ textDecoration: 'none', transition: 'color 0.2s' }}>Revenue Calculator</Link></li>
                            <li><Link to="/missed-call-text-back-software-for-restaurants" className="text-muted hover-text-white" style={{ textDecoration: 'none', transition: 'color 0.2s' }}>Missed-Call Software</Link></li>
                            <li><Link to="/restaurant-phone-ordering-system" className="text-muted hover-text-white" style={{ textDecoration: 'none', transition: 'color 0.2s' }}>Phone Ordering System</Link></li>
                            <li><Link to="/square-online-ordering-for-restaurants" className="text-muted hover-text-white" style={{ textDecoration: 'none', transition: 'color 0.2s' }}>Square Ordering</Link></li>
                            <li><Link to="/clover-online-ordering-for-restaurants" className="text-muted hover-text-white" style={{ textDecoration: 'none', transition: 'color 0.2s' }}>Clover Ordering</Link></li>
                            <li><Link to="/restaurant-online-ordering-system" className="text-muted hover-text-white" style={{ textDecoration: 'none', transition: 'color 0.2s' }}>Online Ordering System</Link></li>
                            <li><Link to="/ai-video-generator-for-restaurants" className="text-muted hover-text-white" style={{ textDecoration: 'none', transition: 'color 0.2s' }}>AI Video Generator</Link></li>
                            <li><Link to="/social-media-ordering-for-restaurants" className="text-muted hover-text-white" style={{ textDecoration: 'none', transition: 'color 0.2s' }}>Social Media Ordering</Link></li>
                            <li><Link to="/restaurant-re-engagement-campaigns" className="text-muted hover-text-white" style={{ textDecoration: 'none', transition: 'color 0.2s' }}>Re-engagement Campaigns</Link></li>
                            <li><Link to="/restaurant-social-ordering-playbook" className="text-muted hover-text-white" style={{ textDecoration: 'none', transition: 'color 0.2s' }}>Social Ordering Playbook</Link></li>
                        </ul>
                    </div>
                </div>

                <div style={{
                    borderTop: '1px solid var(--section-border)',
                    paddingTop: '32px',
                    display: 'flex',
                    justifyContent: 'space-between',
                    alignItems: 'center',
                    flexWrap: 'wrap',
                    gap: '16px'
                }}>
                    <p className="text-muted" style={{ fontSize: '0.9rem' }}>
                        © {new Date().getFullYear()} Settro Technologies Inc. All rights reserved.
                    </p>
                    <p className="text-muted" style={{ fontSize: '0.9rem' }}>
                        Made with <span style={{ color: 'var(--error-color)' }}>❤</span> in NY
                    </p>
                </div>
            </div>
        </footer>
    );
}
