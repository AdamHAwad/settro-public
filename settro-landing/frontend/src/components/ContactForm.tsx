import { useState } from 'react';

interface ContactFormProps {
    isOpen: boolean;
    onClose: () => void;
}

export default function ContactForm({ isOpen, onClose }: ContactFormProps) {
    const [formData, setFormData] = useState({
        name: '',
        email: '',
        phone: '',
        restaurantName: '',
        message: '',
    });
    const [isSubmitting, setIsSubmitting] = useState(false);
    const [submitStatus, setSubmitStatus] = useState<'idle' | 'success' | 'error'>('idle');

    if (!isOpen) return null;

    const handleSubmit = async (e: React.FormEvent) => {
        e.preventDefault();
        setIsSubmitting(true);
        setSubmitStatus('idle');

        try {
            const response = await fetch(`${import.meta.env.VITE_BACKEND_URL}/api/contact`, {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify(formData),
            });
            const data = await response.json();

            if (data.success) {
                setSubmitStatus('success');
                setFormData({
                    name: '',
                    email: '',
                    phone: '',
                    restaurantName: '',
                    message: '',
                });

                setTimeout(() => {
                    onClose();
                    setSubmitStatus('idle');
                }, 2000);
            } else {
                setSubmitStatus('error');
            }
        } catch (error) {
            console.error('Failed to submit contact form:', error);
            setSubmitStatus('error');
        } finally {
            setIsSubmitting(false);
        }
    };

    const handleChange = (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) => {
        setFormData({
            ...formData,
            [e.target.name]: e.target.value,
        });
    };

    return (
        <div className="modal-container">
            <div className="modal-backdrop" onClick={onClose}></div>
            <div className="modal-content" style={{ padding: '32px', fontFamily: 'var(--font-sans)' }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '24px' }}>
                    <div>
                        <h2 style={{ fontSize: '1.5rem', fontWeight: 700, color: 'var(--text-color)', marginBottom: '4px' }}>Get Started</h2>
                        <p style={{ color: 'var(--text-muted)', fontSize: '0.875rem' }}>Tell us about your restaurant</p>
                    </div>
                    <button onClick={onClose} style={{ background: 'none', border: 'none', color: 'var(--text-reassurance)', cursor: 'pointer' }}>
                        <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                            <path d="M18 6L6 18M6 6l12 12" />
                        </svg>
                    </button>
                </div>

                <form onSubmit={handleSubmit} style={{ display: 'flex', flexDirection: 'column', gap: '16px' }}>
                    <div>
                        <label style={{ display: 'block', color: 'var(--text-label)', fontSize: '0.875rem', fontWeight: 500, marginBottom: '8px' }}>Your Name *</label>
                        <input
                            name="name"
                            type="text"
                            required
                            value={formData.name}
                            onChange={handleChange}
                            placeholder="John Doe"
                            style={{
                                width: '100%',
                                padding: '10px 16px',
                                borderRadius: '8px',
                                background: 'var(--input-bg)',
                                border: '1px solid var(--input-border)',
                                color: 'var(--text-color)',
                                fontSize: '0.875rem',
                                outline: 'none',
                                fontFamily: 'var(--font-sans)'
                            }}
                        />
                    </div>

                    <div>
                        <label style={{ display: 'block', color: 'var(--text-label)', fontSize: '0.875rem', fontWeight: 500, marginBottom: '8px' }}>Email Address *</label>
                        <input
                            name="email"
                            type="email"
                            required
                            value={formData.email}
                            onChange={handleChange}
                            placeholder="john@restaurant.com"
                            style={{
                                width: '100%',
                                padding: '10px 16px',
                                borderRadius: '8px',
                                background: 'var(--input-bg)',
                                border: '1px solid var(--input-border)',
                                color: 'var(--text-color)',
                                fontSize: '0.875rem',
                                outline: 'none',
                                fontFamily: 'var(--font-sans)'
                            }}
                        />
                    </div>

                    <div>
                        <label style={{ display: 'block', color: 'var(--text-label)', fontSize: '0.875rem', fontWeight: 500, marginBottom: '8px' }}>Restaurant Name *</label>
                        <input
                            name="restaurantName"
                            type="text"
                            required
                            value={formData.restaurantName}
                            onChange={handleChange}
                            placeholder="Joe's Pizza"
                            style={{
                                width: '100%',
                                padding: '10px 16px',
                                borderRadius: '8px',
                                background: 'var(--input-bg)',
                                border: '1px solid var(--input-border)',
                                color: 'var(--text-color)',
                                fontSize: '0.875rem',
                                outline: 'none',
                                fontFamily: 'var(--font-sans)'
                            }}
                        />
                    </div>

                    <div>
                        <label style={{ display: 'block', color: 'var(--text-label)', fontSize: '0.875rem', fontWeight: 500, marginBottom: '8px' }}>Message (Optional)</label>
                        <textarea
                            name="message"
                            rows={3}
                            value={formData.message}
                            onChange={handleChange}
                            placeholder="Any questions?"
                            style={{
                                width: '100%',
                                padding: '10px 16px',
                                borderRadius: '8px',
                                background: 'var(--input-bg)',
                                border: '1px solid var(--input-border)',
                                color: 'var(--text-color)',
                                fontSize: '0.875rem',
                                outline: 'none',
                                resize: 'none',
                                fontFamily: 'var(--font-sans)'
                            }}
                        />
                    </div>

                    {submitStatus === 'success' && (
                        <div style={{ padding: '12px', borderRadius: '8px', background: 'var(--success-bg)', color: 'var(--success-text)', fontSize: '0.875rem' }}>
                            Thanks! We'll be in touch shortly.
                        </div>
                    )}

                    <button
                        type="submit"
                        className="btn btn-primary"
                        disabled={isSubmitting}
                        style={{ width: '100%', marginTop: '8px', fontFamily: 'var(--font-sans)' }}
                    >
                        {isSubmitting ? 'Sending...' : 'Send Message'}
                    </button>
                </form>
            </div>
        </div>
    );
}
