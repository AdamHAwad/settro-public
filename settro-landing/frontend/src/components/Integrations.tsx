
import { useTheme } from '../contexts/ThemeContext';
import toastLogo from '../assets/logo-toast.svg';
import toastLogoWhite from '../assets/logo-toast-white.svg';
import squareLogo from '../assets/logo-square.svg';
import squareLogoWhite from '../assets/logo-square-white.svg';
import cloverLogo from '../assets/logo-clover.svg';
import cloverLogoWhite from '../assets/logo-clover-white.svg';
import touchbistroLogo from '../assets/logo-touchbistro.svg';
import touchbistroLogoWhite from '../assets/logo-touchbistro-white.svg';

export default function Integrations() {
    const { theme } = useTheme();
    const isDark = theme === 'dark';

    const integrations = [
        {
            name: 'Square',
            active: true,
            color: 'var(--text-muted)',
            logo: isDark ? squareLogoWhite : squareLogo,
            logoHeight: '32px',
        },
        {
            name: 'Clover',
            active: true,
            color: 'var(--text-muted)',
            logo: isDark ? cloverLogoWhite : cloverLogo,
            logoHeight: '32px',
        },
        {
            name: 'ToastTab',
            active: false,
            color: 'var(--text-muted)',
            logo: isDark ? toastLogoWhite : toastLogo,
            logoHeight: '28px',
        },
        {
            name: 'TouchBistro',
            active: false,
            color: 'var(--text-muted)',
            logo: isDark ? touchbistroLogoWhite : touchbistroLogo,
            logoHeight: '32px',
        },
    ];

    return (
        <section style={{
            padding: '60px 0',
            position: 'relative',
        }}>
            <div className="container">
                <div style={{ textAlign: 'center', marginBottom: '40px' }}>
                    <p style={{
                        fontSize: '0.8rem',
                        fontWeight: 600,
                        textTransform: 'uppercase',
                        letterSpacing: '0.15em',
                        color: 'var(--section-label-color)',
                    }}>
                        POS Integrations
                    </p>
                </div>

                <div style={{
                    display: 'flex',
                    justifyContent: 'center',
                    alignItems: 'center',
                    gap: '24px',
                    flexWrap: 'wrap',
                }}>
                    {integrations.map((item, index) => (
                        <div
                            key={index}
                            style={{
                                display: 'flex',
                                flexDirection: 'column',
                                alignItems: 'center',
                                gap: '12px',
                                padding: '24px 32px',
                                borderRadius: '16px',
                                background: item.active
                                    ? 'rgba(255, 107, 0, 0.06)'
                                    : 'var(--inactive-card-bg)',
                                border: item.active
                                    ? '1px solid rgba(255, 107, 0, 0.2)'
                                    : `1px solid var(--inactive-card-border)`,
                                minWidth: '140px',
                                position: 'relative',
                                opacity: item.active ? 1 : 0.7,
                                transition: 'all 0.3s ease',
                            }}
                        >
                            {/* Active indicator */}
                            {item.active && (
                                <div style={{
                                    position: 'absolute',
                                    top: '-1px',
                                    left: '50%',
                                    transform: 'translateX(-50%)',
                                    padding: '2px 10px',
                                    background: 'linear-gradient(135deg, #ff6b00, #ff8c3a)',
                                    borderRadius: '0 0 8px 8px',
                                    fontSize: '0.65rem',
                                    fontWeight: 700,
                                    color: 'white',
                                    textTransform: 'uppercase',
                                    letterSpacing: '0.08em',
                                }}>
                                    Live
                                </div>
                            )}

                            <img
                                src={item.logo}
                                alt={`${item.name} logo`}
                                style={{
                                    height: item.logoHeight,
                                    width: 'auto',
                                    opacity: item.active ? 1 : 0.8,
                                    filter: item.active ? 'none' : 'grayscale(100%)',
                                }}
                            />

                            <span style={{
                                fontSize: '0.95rem',
                                fontWeight: 600,
                                color: item.active ? 'var(--text-color)' : 'var(--text-muted)',
                            }}>
                                {item.name}
                            </span>

                            {!item.active && (
                                <span style={{
                                    fontSize: '0.7rem',
                                    fontWeight: 500,
                                    color: 'var(--text-reassurance)',
                                    textTransform: 'uppercase',
                                    letterSpacing: '0.08em',
                                }}>
                                    Coming Soon
                                </span>
                            )}
                        </div>
                    ))}
                </div>
            </div>
        </section>
    );
}
