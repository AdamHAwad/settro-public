import Navbar from '../components/Navbar';
import Footer from '../components/Footer';

export default function TestPage() {
    return (
        <div style={{ minHeight: '100vh', background: 'var(--bg-color)', color: 'var(--text-color)' }}>
            <Navbar />

            <main style={{ paddingTop: '100px', paddingBottom: '80px' }}>
                <div className="container">
                    <h1 style={{
                        fontSize: 'clamp(2rem, 4vw, 3rem)',
                        fontWeight: 700,
                        marginBottom: '40px',
                        textAlign: 'center'
                    }}>
                        Online Ordering (Test)
                    </h1>

                    <div style={{
                        width: '100%',
                        background: 'white',
                        borderRadius: '12px',
                        overflow: 'hidden'
                    }}>
                        <iframe
                            src="https://online.skytab.com/8a0929a248b1f7933ca207560ea6fde9"
                            style={{ width: '100%', minHeight: '900px', border: 'none' }}
                            loading="lazy"
                            allowFullScreen
                            title="SkyTab Online Ordering"
                        />
                    </div>
                </div>
            </main>

            <Footer />
        </div>
    );
}
