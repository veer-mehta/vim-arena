// Other games on itch.io can share this storage, so every key starts with the name of the game
const SCORES_KEY = 'vim_arena_scores';
const NAME_KEY = 'vim_arena_name';
const BEST_SCORE_KEY = 'vim_arena_best_score';
const MAX_SCORES = 10;
const MAX_NAME_LENGTH = 10;

interface StoredScore {
	playerName: string;
	score: number;
	date: string;
}

export interface ScoreEntry extends StoredScore {
	/** Saved under the name that was used last. */
	isMe: boolean;
}

/** A browser can block storage inside the frame of another site; the game still has to work then. */
function read(key: string): string | null {
	try {
		return localStorage.getItem(key);
	} catch (e) {
		console.error('Failed to read from storage', e);
		return null;
	}
}

function isScore(entry: Partial<StoredScore> | null): entry is StoredScore {
	return typeof entry?.playerName === 'string' && typeof entry.score === 'number' && typeof entry.date === 'string';
}

function readScores(): StoredScore[] {
	try {
		const stored: unknown = JSON.parse(read(SCORES_KEY) ?? '[]');
		return Array.isArray(stored) ? stored.filter(isScore) : [];
	} catch (e) {
		console.error('Ignoring damaged scores', e);
		return [];
	}
}

/** The best scores saved on this device, best first. */
export function loadScores(): ScoreEntry[] {
	const name = loadPlayerName();
	return readScores().map(entry => ({ ...entry, isMe: entry.playerName === name }));
}

/** The name of the last saved score, or '' before the first one. */
export function loadPlayerName(): string {
	return read(NAME_KEY) ?? '';
}

/** How a typed name is saved; without one, the last name is used again. */
export function toPlayerName(typed?: string): string {
	return typed?.trim().slice(0, MAX_NAME_LENGTH).toUpperCase() || loadPlayerName() || 'PLAYER';
}

/** Throws when the browser does not allow storing. */
export function saveScore(typedName: string | undefined, score: number): void {
	const playerName = toPlayerName(typedName);
	const scores = [...readScores(), { playerName, score, date: new Date().toISOString() }];
	// Sorting keeps the order of equal scores, so the older one stays ahead
	scores.sort((a, b) => b.score - a.score);
	localStorage.setItem(SCORES_KEY, JSON.stringify(scores.slice(0, MAX_SCORES)));
	localStorage.setItem(NAME_KEY, playerName);
}

/** The most kills in one game on this device, saved or not; 0 if there is none. */
export function loadBestScore(): number {
	return Number(read(BEST_SCORE_KEY)) || 0;
}

export function saveBestScore(kills: number): void {
	try {
		localStorage.setItem(BEST_SCORE_KEY, String(kills));
	} catch (e) {
		console.error('Failed to store the best score', e);
	}
}
