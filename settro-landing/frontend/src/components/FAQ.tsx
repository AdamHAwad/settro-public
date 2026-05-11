import { useState } from 'react';
import faqItems from '../content/faqItems.json';

interface FAQItemProps {
    question: string;
    answer: string;
}

export interface FAQEntry {
    question: string;
    answer: string;
}

export const FAQ_ITEMS: FAQEntry[] = faqItems as FAQEntry[];

function FAQItem({ question, answer }: FAQItemProps) {
    const [isOpen, setIsOpen] = useState(false);

    return (
        <div style={{
            borderBottom: '1px solid var(--badge-border)',
            marginBottom: '16px'
        }}>
            <button
                onClick={() => setIsOpen(!isOpen)}
                style={{
                    width: '100%',
                    textAlign: 'left',
                    padding: '20px 0',
                    background: 'none',
                    border: 'none',
                    color: 'var(--text-color)',
                    fontSize: '1.1rem',
                    fontWeight: 600,
                    cursor: 'pointer',
                    display: 'flex',
                    justifyContent: 'space-between',
                    alignItems: 'center',
                    fontFamily: 'var(--font-sans)'
                }}
            >
                {question}
                <span style={{
                    fontSize: '1.5rem',
                    color: 'var(--primary-color)',
                    transform: isOpen ? 'rotate(45deg)' : 'rotate(0)',
                    transition: 'transform 0.3s ease'
                }}>+</span>
            </button>
            <div style={{
                height: isOpen ? 'auto' : 0,
                overflow: 'hidden',
                transition: 'all 0.3s ease',
                opacity: isOpen ? 1 : 0
            }}>
                <p style={{
                    paddingBottom: '24px',
                    color: 'var(--text-muted)',
                    lineHeight: 1.6,
                    fontFamily: 'var(--font-sans)'
                }}>
                    {answer}
                </p>
            </div>
        </div>
    );
}

export default function FAQ() {
    return (
        <section id="faq" style={{ padding: '120px 0' }}>
            <div className="container">
                <div style={{ textAlign: 'center', marginBottom: '60px' }}>
                    <h2 style={{ fontSize: 'clamp(2rem, 4vw, 3rem)', fontWeight: 800, marginBottom: '24px' }}>
                        Questions restaurant owners ask us
                    </h2>
                </div>

                <div style={{
                    display: 'grid',
                    gridTemplateColumns: 'repeat(auto-fit, minmax(300px, 1fr))',
                    gap: '40px',
                    maxWidth: '1000px',
                    margin: '0 auto'
                }}>
                    <div style={{ gridColumn: '1 / -1' }}>
                        {FAQ_ITEMS.map((faq, index) => (
                            <FAQItem key={index} {...faq} />
                        ))}
                    </div>
                </div>
            </div>
        </section>
    );
}
