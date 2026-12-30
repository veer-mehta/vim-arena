import { useEffect, useRef, useState } from 'react';
import type { Game, Types } from 'phaser';
import { loadFonts } from '../game/text';

interface GameBackgroundProps {
    /** Must stay the same function between renders. */
    loadScene: () => Promise<Types.Scenes.SceneType>;
}

/** Fills its parent with a running scene. Phaser is large, so the page is shown first and the scene fades in later. */
export function GameBackground({ loadScene }: GameBackgroundProps) {
    const containerRef = useRef<HTMLDivElement>(null);
    const [isReady, setIsReady] = useState(false);

    useEffect(() => {
        let game: Game | null = null;
        let isUnmounted = false;
        Promise.all([import('../game/createGame'), loadScene(), loadFonts()])
            .then(([{ createGame }, scene]) => {
                if (isUnmounted || !containerRef.current) return;
                game = createGame(containerRef.current, scene);
                setIsReady(true);
            })
            .catch(e => console.error('Failed to load the background', e));

        return () => {
            isUnmounted = true;
            game?.destroy(true);
        };
    }, [loadScene]);

    return (
        <div
            ref={containerRef}
            aria-hidden="true"
            style={{ position: 'absolute', inset: 0, overflow: 'hidden', opacity: isReady ? 1 : 0, transition: 'opacity 0.6s' }}
        />
    );
}
