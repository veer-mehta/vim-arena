import type { KillSource } from './GameState';

type SquareKind = 'player' | 'tower' | 'crash';

export function getKillSquares(killsBy: Readonly<Record<KillSource, number>>, max: number): { killsPerSquare: number; squares: SquareKind[] } {
	const player = killsBy.player + killsBy.ultimate;
	const total = player + killsBy.tower + killsBy.crash;
	const killsPerSquare = Math.max(1, Math.ceil(total / max));
	const squares = Array.from({ length: Math.ceil(total / killsPerSquare) }, (_, i): SquareKind => {
		const kill = i * killsPerSquare;
		if (kill < player) return 'player';
		return kill < player + killsBy.tower ? 'tower' : 'crash';
	});
	return { killsPerSquare, squares };
}
