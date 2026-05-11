import { useEffect, useRef } from 'react';

interface VideoModalProps {
    isOpen: boolean;
    onClose: () => void;
}

export default function VideoModal({ isOpen, onClose }: VideoModalProps) {
    const videoRef = useRef<HTMLVideoElement>(null);

    useEffect(() => {
        if (!isOpen || !videoRef.current) return;

        const video = videoRef.current;
        video.pause();
        video.currentTime = 0;

        const playPromise = video.play();
        if (playPromise && typeof playPromise.catch === 'function') {
            playPromise.catch(() => {});
        }

        return () => {
            video.pause();
            video.currentTime = 0;
        };
    }, [isOpen]);

    if (!isOpen) return null;

    return (
        <div className="modal-container">
            <div className="modal-backdrop" onClick={onClose}></div>
            <div className="modal-content" style={{ maxWidth: '500px', padding: 0, background: 'black', border: '1px solid #333' }}>
                <div style={{ position: 'relative', aspectRatio: '9/16', background: '#000' }}>
                    <button
                        onClick={onClose}
                        style={{
                            position: 'absolute',
                            top: '-40px',
                            right: '0',
                            background: 'none',
                            border: 'none',
                            color: 'white',
                            cursor: 'pointer',
                            zIndex: 10
                        }}
                    >
                        <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                            <path d="M18 6L6 18M6 6l12 12" />
                        </svg>
                    </button>

                    <video
                        ref={videoRef}
                        controls
                        playsInline
                        style={{ width: '100%', height: '100%', display: 'block' }}
                    >
                        <source src="/intro-video.mp4" type="video/mp4" />
                        Your browser does not support the video tag.
                    </video>
                </div>
            </div>
        </div>
    );
}
