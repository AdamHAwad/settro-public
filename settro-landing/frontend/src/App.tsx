import { lazy, Suspense, useState } from 'react';
import { BrowserRouter as Router, Routes, Route } from 'react-router-dom';
import { ThemeProvider } from './contexts/ThemeContext';
import Navbar from './components/Navbar';
import Hero from './components/Hero';
import Features from './components/Features';
import PromoReelsSpotlight from './components/PromoReelsSpotlight';
import HowItWorks from './components/HowItWorks';
import CTA from './components/CTA';
import Footer from './components/Footer';
import RevenueLossCounter from './components/RevenueLossCounter';
import ProblemStats from './components/ProblemStats';
import Pricing from './components/Pricing';
import Integrations from './components/Integrations';
import FAQ from './components/FAQ';
import McpAttributionBridge from './components/McpAttributionBridge';
import SeoHead from './seo/SeoHead';
import { ROUTE_SEO } from './seo/routeSeo';
import { OWNER_QUESTION_PAGE_KEYS } from './content/ownerQuestionPages';
import { SOLUTION_PAGE_KEYS, type SolutionPageKey } from './content/pageKeys';
const VideoModal = lazy(() => import('./components/VideoModal'));
const PrivacyPolicy = lazy(() => import('./pages/PrivacyPolicy'));
const TermsOfService = lazy(() => import('./pages/TermsOfService'));
const TestPage = lazy(() => import('./pages/TestPage'));
const Calculator = lazy(() => import('./pages/Calculator'));
const OwnerQuestionPage = lazy(() => import('./pages/OwnerQuestionPage'));
const SolutionPage = lazy(() => import('./pages/SolutionPage'));
const SocialOrderingPlaybook = lazy(() => import('./pages/SocialOrderingPlaybook'));

function LandingPage({ onVideoClick }: { onVideoClick: () => void }) {
  return (
    <div style={{ backgroundColor: 'var(--bg-color)', minHeight: '100vh', color: 'var(--text-color)' }}>
      <div className="noise-overlay"></div>
      <Navbar />
      <main>
        <Hero onVideoClick={onVideoClick} />
        <RevenueLossCounter />
        <Features />
        <PromoReelsSpotlight onVideoClick={onVideoClick} />
        <Integrations />
        <ProblemStats />
        <Pricing />
        <HowItWorks />
        <FAQ />
        <CTA />
      </main>
      <Footer />
    </div>
  );
}

import ScrollToAnchor from './components/ScrollToAnchor';

const solutionPagePathByKey: Record<SolutionPageKey, string> = {
  missedCallSoftware: '/missed-call-text-back-software-for-restaurants',
  phoneOrderingSystem: '/restaurant-phone-ordering-system',
  squareOnlineOrdering: '/square-online-ordering-for-restaurants',
  cloverOnlineOrdering: '/clover-online-ordering-for-restaurants',
  aiVideoGenerator: '/ai-video-generator-for-restaurants',
  socialMediaOrdering: '/social-media-ordering-for-restaurants',
  restaurantOnlineOrderingSystem: '/restaurant-online-ordering-system',
  restaurantReEngagementCampaigns: '/restaurant-re-engagement-campaigns'
};

export default function App() {
  const [isVideoOpen, setIsVideoOpen] = useState(false);

  return (
    <ThemeProvider>
      <Router>
        <McpAttributionBridge />
        <ScrollToAnchor />
        <Routes>
          <Route path="/" element={
            <>
              <SeoHead config={ROUTE_SEO.home} />
              <LandingPage
                onVideoClick={() => setIsVideoOpen(true)}
              />
            </>
          } />
          <Route path="/privacy" element={<Suspense fallback={null}><PrivacyPolicy /></Suspense>} />
          <Route path="/terms" element={<Suspense fallback={null}><TermsOfService /></Suspense>} />
          <Route path="/test" element={<Suspense fallback={null}><TestPage /></Suspense>} />
          <Route path="/calculator" element={<Suspense fallback={null}><Calculator /></Suspense>} />
          {OWNER_QUESTION_PAGE_KEYS.map((pageKey) => (
            <Route
              key={pageKey}
              path={ROUTE_SEO[pageKey].routePath}
              element={<Suspense fallback={null}><OwnerQuestionPage pageKey={pageKey} /></Suspense>}
            />
          ))}
          {SOLUTION_PAGE_KEYS.map((pageKey) => (
            <Route
              key={pageKey}
              path={solutionPagePathByKey[pageKey]}
              element={<Suspense fallback={null}><SolutionPage pageKey={pageKey} /></Suspense>}
            />
          ))}
          <Route
            path="/restaurant-social-ordering-playbook"
            element={<Suspense fallback={null}><SocialOrderingPlaybook /></Suspense>}
          />
        </Routes>

        {isVideoOpen && (
          <Suspense fallback={null}>
            <VideoModal isOpen={isVideoOpen} onClose={() => setIsVideoOpen(false)} />
          </Suspense>
        )}
      </Router>
    </ThemeProvider>
  );
}
