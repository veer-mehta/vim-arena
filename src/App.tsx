import { lazy, Suspense } from 'react';
import { Routes, Route, Navigate } from 'react-router-dom';
import DashboardPage from './pages/DashboardPage';
import LeaderboardPage from './pages/LeaderboardPage';

const GamePage = lazy(() => import('./pages/GamePage').catch(e => {
    console.error('Failed to load the game', e);
    return { default: () => <div className="page">COULD NOT LOAD THE GAME, PLEASE RELOAD THE PAGE</div> };
}));

export default function App() {
    return (
        <Suspense fallback={null}>
            <Routes>
                <Route path="/" element={<DashboardPage />} />
                <Route path="/leaderboard" element={<LeaderboardPage />} />
                <Route path="/play/:fileType?" element={<GamePage />} />
                <Route path="/tutorial" element={<GamePage mode="tutorial" />} />
                <Route path="*" element={<Navigate to="/" replace />} />
            </Routes>
        </Suspense>
    );
}
