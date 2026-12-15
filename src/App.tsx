import { lazy, Suspense, useEffect } from 'react';
import { HashRouter, Route, Routes, useLocation } from 'react-router-dom';
import Home from './pages/Home';
import { BottomNav, ToastHost } from './components/ui';
import { EmergencyOverlay } from './components/EmergencyOverlay';
import { startBed } from './bed';
import { ensureInitialData } from './demo/scenarios';

// экраны с графиками грузятся лениво - главная открывается быстрее
const Sleep = lazy(() => import('./pages/Sleep'));
const Vitals = lazy(() => import('./pages/Vitals'));
const Devices = lazy(() => import('./pages/Devices'));
const Assistant = lazy(() => import('./pages/Assistant'));
const Report = lazy(() => import('./pages/Report'));
const Demo = lazy(() => import('./pages/Demo'));
const Settings = lazy(() => import('./pages/Settings'));

function ScrollTop() {
  const { pathname } = useLocation();
  useEffect(() => {
    window.scrollTo(0, 0);
  }, [pathname]);
  return null;
}

function PageSkeleton() {
  return (
    <div className="page" aria-busy="true" aria-label="Загрузка">
      <div style={{ height: 44 }} />
      {[120, 220, 180].map((h) => (
        <div key={h} className="card" style={{ height: h, opacity: 0.5 }} />
      ))}
    </div>
  );
}

export default function App() {
  useEffect(() => {
    ensureInitialData();
    void startBed();
  }, []);

  return (
    <HashRouter>
      <ScrollTop />
      <div className="app">
        <Suspense fallback={<PageSkeleton />}>
          <Routes>
            <Route path="/" element={<Home />} />
            <Route path="/sleep" element={<Sleep />} />
            <Route path="/vitals" element={<Vitals />} />
            <Route path="/devices" element={<Devices />} />
            <Route path="/assistant" element={<Assistant />} />
            <Route path="/report" element={<Report />} />
            <Route path="/demo" element={<Demo />} />
            <Route path="/settings" element={<Settings />} />
            <Route path="*" element={<Home />} />
          </Routes>
        </Suspense>
        <BottomNav />
        <ToastHost />
        <EmergencyOverlay />
      </div>
    </HashRouter>
  );
}
