import React, { useState } from 'react';

const MiniCalculator: React.FC = () => {
    const [missedCalls, setMissedCalls] = useState(5);
    const averageOrderValue = 50;
    const monthlyLoss = missedCalls * 30 * averageOrderValue;

    return (
        <div style={{
            background: 'var(--input-bg)',
            backdropFilter: 'blur(10px)',
            borderRadius: '16px',
            padding: '20px',
            border: '1px solid var(--input-border)',
            marginTop: '24px',
            maxWidth: '400px'
        }}>
            <div style={{ marginBottom: '16px' }}>
                <label style={{
                    display: 'block',
                    color: 'var(--text-muted)',
                    fontSize: '0.875rem',
                    marginBottom: '8px',
                    fontWeight: 500
                }}>
                    Daily Missed Calls: <span style={{ color: 'var(--text-color)', fontWeight: 700 }}>{missedCalls}</span>
                </label>
                <input
                    type="range"
                    min="1"
                    max="20"
                    value={missedCalls}
                    onChange={(e) => setMissedCalls(parseInt(e.target.value))}
                    style={{
                        width: '100%',
                        accentColor: 'var(--error-color)',
                        cursor: 'pointer'
                    }}
                />
            </div>

            <div style={{ display: 'flex', alignItems: 'center', gap: '12px' }}>
                <div style={{
                    fontSize: '2rem',
                    fontWeight: 800,
                    color: 'var(--error-color)',
                    lineHeight: 1
                }}>
                    ${monthlyLoss.toLocaleString()}
                </div>
                <div style={{
                    color: 'var(--text-label)',
                    fontSize: '0.875rem',
                    lineHeight: 1.4
                }}>
                    Revenue lost<br />per month
                </div>
            </div>
        </div>
    );
};

export default MiniCalculator;
