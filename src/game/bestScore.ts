const BEST_SCORE_KEY = 'vim_arena_best_score';

export function loadBestScore(): number {
	try {
		return Number(localStorage.getItem(BEST_SCORE_KEY)) || 0;
	} catch (e) {
		console.error('Failed to read the best score', e);
		return 0;
	}
}

export function saveBestScore(kills: number): void {
	try {
		localStorage.setItem(BEST_SCORE_KEY, String(kills));
	} catch (e) {
		console.error('Failed to store the best score', e);
	}
}
