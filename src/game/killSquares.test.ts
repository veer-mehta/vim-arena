import { describe, expect, it } from 'vitest';
import { getKillSquares } from './killSquares';

describe('kill squares', () => {
	it('has one square per kill, the player\'s first', () => {
		expect(getKillSquares({ player: 1, ultimate: 1, tower: 2, crash: 1 }, 10))
			.toEqual({ killsPerSquare: 1, squares: ['player', 'player', 'tower', 'tower', 'crash'] });
	});

	it('is empty without kills', () => {
		expect(getKillSquares({ player: 0, ultimate: 0, tower: 0, crash: 0 }, 10)).toEqual({ killsPerSquare: 1, squares: [] });
	});

	it('stands for more kills per square when they would not fit', () => {
		const { killsPerSquare, squares } = getKillSquares({ player: 10, ultimate: 0, tower: 10, crash: 5 }, 10);
		expect(killsPerSquare).toBe(3);
		expect(squares).toEqual(['player', 'player', 'player', 'player', 'tower', 'tower', 'tower', 'crash', 'crash']);
	});
});
