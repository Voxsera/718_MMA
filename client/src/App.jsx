import { lazy, Suspense } from 'react';
import { Routes, Route, useLocation } from 'react-router-dom';
import { AnimatePresence } from 'framer-motion';
import Navbar from './components/Navbar.jsx';
import Footer from './components/Footer.jsx';
import ScrollToTop from './components/ScrollToTop.jsx';
// import Preloader from './components/Preloader.jsx'; // old loading-bar intro — swap back anytime
import SplashScreen from './components/splash/SplashScreen.jsx';
import TargetCursor from './components/TargetCursor.jsx';
import AppInstallPrompt from './components/AppInstallPrompt.jsx';
import Home from './pages/Home.jsx';
import Courses from './pages/Courses.jsx';
import CourseDetail from './pages/CourseDetail.jsx';
import Memberships from './pages/Memberships.jsx';
import Events from './pages/Events.jsx';
import Achievements from './pages/Achievements.jsx';
import Food from './pages/Food.jsx';
import Collaboration from './pages/Collaboration.jsx';
import Trial from './pages/Trial.jsx';
import About from './pages/About.jsx';
import Certifications from './pages/Certifications.jsx';
import CertificationDetail from './pages/CertificationDetail.jsx';
import Merchandise from './pages/Merchandise.jsx';
import Physio from './pages/Physio.jsx';
import Login from './pages/Login.jsx';
import Dashboard from './pages/Dashboard.jsx';
import Terms from './pages/Terms.jsx';
import Privacy from './pages/Privacy.jsx';

// Member app (/app) and gym TV board (/tv) load separately, without the website's navbar/footer/intro.
const MemberApp = lazy(() => import('./member/MemberApp.jsx'));
const TvBoard = lazy(() => import('./member/TvBoard.jsx'));
const appFallback = <div style={{ minHeight: '100vh', background: '#040404' }} />;

export default function App() {
  const location = useLocation();
  if (location.pathname === '/app' || location.pathname.startsWith('/app/')) {
    return <Suspense fallback={appFallback}><Routes><Route path="/app/*" element={<MemberApp />} /></Routes></Suspense>;
  }
  if (location.pathname === '/tv') return <Suspense fallback={appFallback}><TvBoard /></Suspense>;
  return (
    <>
      <SplashScreen />
      <TargetCursor
        targetSelector=".card, .course-card, .review-card, .price-card, .timing, .coach-badge, .tcard"
        spinDuration={2}
        hideDefaultCursor={true}
        parallaxOn={true}
        cursorColor="#ffffff"
        cursorColorOnTarget="#e8112d"
      />
      <ScrollToTop />
      <Navbar />
      <AnimatePresence mode="wait">
        <Routes location={location} key={location.pathname}>
          <Route path="/" element={<Home />} />
          <Route path="/courses" element={<Courses />} />
          <Route path="/courses/:slug" element={<CourseDetail />} />
          <Route path="/memberships" element={<Memberships />} />
          <Route path="/events" element={<Events />} />
          <Route path="/achievements" element={<Achievements />} />
          <Route path="/food" element={<Food />} />
          <Route path="/collaboration" element={<Collaboration />} />
          <Route path="/trial" element={<Trial />} />
          <Route path="/about" element={<About />} />
          <Route path="/certifications" element={<Certifications />} />
          <Route path="/certifications/:certId" element={<CertificationDetail />} />
          <Route path="/merchandise" element={<Merchandise />} />
          <Route path="/physio" element={<Physio />} />
          <Route path="/login" element={<Login />} />
          <Route path="/dashboard" element={<Dashboard />} />
          <Route path="/terms" element={<Terms />} />
          <Route path="/privacy" element={<Privacy />} />
          <Route path="*" element={<Home />} />
        </Routes>
      </AnimatePresence>
      <Footer />
      <AppInstallPrompt />
    </>
  );
}
