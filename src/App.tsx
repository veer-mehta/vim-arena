import { lazy, Suspense } from 'react';
import { Routes, Route, Navigate } from 'react-router-dom';
import { SpeedInsights } from '@vercel/speed-insights/react';
import { Analytics } from "@vercel/analytics/react";
import { AuthProvider } from './context/AuthContext';
import { ThemeProvider } from './context/ThemeContext';
import LoginPage from './pages/LoginPage';
import DashboardPage from './pages/DashboardPage';
import LeaderboardPage from './pages/LeaderboardPage';

// Loaded on demand, because it brings in Phaser, which is far larger than the rest of the site
const GamePage = lazy(() => import('./pages/GamePage').catch(e => {
    console.error('Failed to load the game', e);
    return { default: () => <div className="page">COULD NOT LOAD THE GAME, PLEASE RELOAD THE PAGE</div> };
}));

export default function App() {
    return (
        <ThemeProvider>
            <AuthProvider>
                <Suspense fallback={null}>
                    <Routes>
                        <Route path="/" element={<LoginPage />} />
                        <Route path="/dashboard" element={<DashboardPage />} />
                        <Route path="/leaderboard" element={<LeaderboardPage />} />
                        <Route path="/play" element={<GamePage />} />
                        <Route path="/tutorial" element={<GamePage mode="tutorial" />} />
                        <Route path="*" element={<Navigate to="/dashboard" replace />} />
                    </Routes>
                </Suspense>
            </AuthProvider>
            <SpeedInsights />
            <Analytics />
        </ThemeProvider>
    );
}
