import { useEffect, useRef } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';
import type { Game } from 'phaser';
import { createGame } from '../game/createGame';
import { loadFonts } from '../game/text';
import { Game as MainGame } from '../game/scenes/Game';

export default function GamePage({ mode }: { mode?: string }) {
    const { user, isLoading } = useAuth();
    const navigate = useNavigate();
    const { fileType } = useParams();
    const gameRef = useRef<Game | null>(null);
    const containerRef = useRef<HTMLDivElement>(null);

    useEffect(() => {
        if (!isLoading && !user) {
            navigate('/', { replace: true });
            return;
        }
    }, [user, isLoading, navigate]);

    useEffect(() => {
        if (isLoading || !user || !containerRef.current) return;

        (window as any).__vimArenaQuit = () => {
            if (gameRef.current) {
                gameRef.current.destroy(true);
                gameRef.current = null;
            }
            navigate('/dashboard');
        };

        (window as any).__vimArenaPlay = () => navigate('/play');

        (window as any).__vimArenaLeaderboard = () => {
            if (gameRef.current) {
                gameRef.current.destroy(true);
                gameRef.current = null;
            }
            navigate('/leaderboard');
        };

        let isUnmounted = false;
        loadFonts().then(() => {
            if (!isUnmounted && containerRef.current) gameRef.current = createGame(containerRef.current, MainGame, { mode, fileType });
        });

        return () => {
            isUnmounted = true;
            if (gameRef.current) {
                gameRef.current.destroy(true);
                gameRef.current = null;
            }
        };
    }, [isLoading, user, navigate, mode, fileType]);

    if (isLoading || !user) return null;

    return <div ref={containerRef} id="game-container" />;
}
