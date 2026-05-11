import { useState } from 'react';
import { Link } from 'react-router-dom';
import AppAttributionLink from './AppAttributionLink';
import { useTheme } from '../contexts/ThemeContext';
import logoWhite from '../assets/final-logo-white.svg';
import logoBlack from '../assets/final-logo-black.svg';

function ThemeToggle() {
    const { theme, toggleTheme } = useTheme();
    const isDark = theme === 'dark';

    return (
        <button
            onClick={toggleTheme}
            style={{
                background: 'var(--badge-bg)',
                border: '1px solid var(--badge-border)',
                borderRadius: '50%',
                width: '36px',
                height: '36px',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                cursor: 'pointer',
                color: 'var(--text-color)',
                transition: 'all 0.3s ease',
                backdropFilter: 'blur(8px)',
                flexShrink: 0,
            }}
            aria-label={`Switch to ${isDark ? 'light' : 'dark'} mode`}
        >
            <div style={{
                transition: 'transform 0.4s cubic-bezier(0.4, 0, 0.2, 1), opacity 0.3s ease',
                transform: isDark ? 'rotate(0deg) scale(1)' : 'rotate(0deg) scale(1)',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
            }}>
                {isDark ? (
                    <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                        <circle cx="12" cy="12" r="5"/>
                        <line x1="12" y1="1" x2="12" y2="3"/>
                        <line x1="12" y1="21" x2="12" y2="23"/>
                        <line x1="4.22" y1="4.22" x2="5.64" y2="5.64"/>
                        <line x1="18.36" y1="18.36" x2="19.78" y2="19.78"/>
                        <line x1="1" y1="12" x2="3" y2="12"/>
                        <line x1="21" y1="12" x2="23" y2="12"/>
                        <line x1="4.22" y1="19.78" x2="5.64" y2="18.36"/>
                        <line x1="18.36" y1="5.64" x2="19.78" y2="4.22"/>
                    </svg>
                ) : (
                    <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                        <path d="M21 12.79A9 9 0 1 1 11.21 3 7 7 0 0 0 21 12.79z"/>
                    </svg>
                )}
            </div>
        </button>
    );
}

export default function Navbar() {
    const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
    const { theme } = useTheme();
    const logo = theme === 'dark' ? logoWhite : logoBlack;

    return (
        <nav style={{
            position: 'sticky',
            top: 0,
            zIndex: 50,
            padding: '12px 0',
            backdropFilter: 'blur(12px)',
            background: 'var(--nav-bg)',
            borderBottom: '1px solid var(--glass-border)'
        }}>
            <div className="container flex justify-between items-center" style={{ height: '60px', position: 'relative' }}>
                <Link to="/" style={{ display: 'flex', alignItems: 'center', textDecoration: 'none' }}>
                    <img src={logo} alt="Settro Logo" style={{ height: '45px', width: 'auto' }} />
                </Link>

                {/* Desktop Links */}
                <div className="hidden-mobile" style={{
                    gap: '32px',
                    alignItems: 'center',
                    position: 'absolute',
                    left: '50%',
                    transform: 'translateX(-50%)'
                }}>
                    <a href="/#features" style={{ color: 'var(--text-muted)', textDecoration: 'none', fontSize: '0.875rem', fontWeight: 500 }}>Features</a>
                    <a href="/#pricing" style={{ color: 'var(--text-muted)', textDecoration: 'none', fontSize: '0.875rem', fontWeight: 500 }}>Pricing</a>
                    <a href="/#how-it-works" style={{ color: 'var(--text-muted)', textDecoration: 'none', fontSize: '0.875rem', fontWeight: 500 }}>How It Works</a>
                    <a href="/#faq" style={{ color: 'var(--text-muted)', textDecoration: 'none', fontSize: '0.875rem', fontWeight: 500 }}>FAQ</a>
                    <Link to="/calculator" style={{ color: 'var(--text-muted)', textDecoration: 'none', fontSize: '0.875rem', fontWeight: 500 }}>Calculator</Link>
                </div>

                {/* Desktop CTA */}
                <div className="hidden-mobile" style={{ gap: '16px', alignItems: 'center' }}>
                    <ThemeToggle />
                    <a href="https://app.settro.net" style={{ color: 'var(--text-color)', textDecoration: 'none', fontSize: '0.875rem', fontWeight: 600 }}>Log in</a>
                    <AppAttributionLink className="btn btn-primary" style={{ padding: '8px 20px', fontSize: '0.875rem' }} targetHref="https://app.settro.net/register">
                        Get Started
                    </AppAttributionLink>
                </div>

                {/* Mobile: Hamburger + Theme Toggle */}
                <div className="mobile-only" style={{ display: 'flex', gap: '8px', alignItems: 'center' }}>
                    <ThemeToggle />
                    <button
                        onClick={() => setMobileMenuOpen(!mobileMenuOpen)}
                        style={{
                            background: 'none',
                            border: 'none',
                            color: 'var(--text-color)',
                            cursor: 'pointer',
                            padding: '8px',
                            display: 'flex',
                            alignItems: 'center',
                            justifyContent: 'center'
                        }}
                        aria-label="Toggle menu"
                    >
                        {mobileMenuOpen ? (
                            <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                                <path d="M18 6L6 18M6 6l12 12" />
                            </svg>
                        ) : (
                            <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                                <path d="M3 12h18M3 6h18M3 18h18" />
                            </svg>
                        )}
                    </button>
                </div>
            </div>

            {/* Mobile Menu Overlay */}
            {mobileMenuOpen && (
                <div style={{
                    position: 'fixed',
                    top: '84px',
                    left: 0,
                    right: 0,
                    background: 'var(--mobile-menu-bg)',
                    backdropFilter: 'blur(12px)',
                    borderBottom: '1px solid var(--glass-border)',
                    padding: '24px',
                    display: 'flex',
                    flexDirection: 'column',
                    gap: '20px',
                    animation: 'slideDown 0.3s ease-out'
                }}>
                    <AppAttributionLink
                        className="btn btn-primary"
                        style={{ width: '100%', marginBottom: '8px' }}
                        targetHref="https://app.settro.net/register"
                        onClick={() => setMobileMenuOpen(false)}
                    >
                        Get Started
                    </AppAttributionLink>
                    <a
                        href="/#features"
                        onClick={() => setMobileMenuOpen(false)}
                        style={{ color: 'var(--text-muted)', textDecoration: 'none', fontSize: '1rem', fontWeight: 500 }}
                    >
                        Features
                    </a>
                    <a
                        href="/#pricing"
                        onClick={() => setMobileMenuOpen(false)}
                        style={{ color: 'var(--text-muted)', textDecoration: 'none', fontSize: '1rem', fontWeight: 500 }}
                    >
                        Pricing
                    </a>
                    <a
                        href="/#how-it-works"
                        onClick={() => setMobileMenuOpen(false)}
                        style={{ color: 'var(--text-muted)', textDecoration: 'none', fontSize: '1rem', fontWeight: 500 }}
                    >
                        How It Works
                    </a>
                    <a
                        href="/#faq"
                        onClick={() => setMobileMenuOpen(false)}
                        style={{ color: 'var(--text-muted)', textDecoration: 'none', fontSize: '1rem', fontWeight: 500 }}
                    >
                        FAQ
                    </a>
                    <Link
                        to="/calculator"
                        onClick={() => setMobileMenuOpen(false)}
                        style={{ color: 'var(--text-muted)', textDecoration: 'none', fontSize: '1rem', fontWeight: 500 }}
                    >
                        Calculator
                    </Link>
                    <a
                        href="https://app.settro.net"
                        style={{ color: 'var(--text-color)', textDecoration: 'none', fontSize: '1rem', fontWeight: 600 }}
                    >
                        Log in
                    </a>
                </div>
            )}
        </nav>
    );
}
