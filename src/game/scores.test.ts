import { beforeEach, expect, it, vi } from 'vitest';
import { loadPlayerName, loadScores, saveScore } from './scores';

let store: Map<string, string>;

beforeEach(() => {
	store = new Map();
	vi.stubGlobal('localStorage', {
		getItem: (key: string) => store.get(key) ?? null,
		setItem: (key: string, value: string) => store.set(key, value)
	});
	vi.spyOn(console, 'error').mockImplementation(() => {});
});

it('keeps the ten best scores, best first and older first when equal', () => {
	for (let kills = 1; kills <= 12; kills++) saveScore(`P${kills}`, kills);
	saveScore('LATE', 12);
	const scores = loadScores();
	expect(scores.map(entry => entry.score)).toEqual([12, 12, 11, 10, 9, 8, 7, 6, 5, 4]);
	expect(scores[0].playerName).toBe('P12');
	expect(scores[1].playerName).toBe('LATE');
});

it('remembers the last name and marks its scores', () => {
	expect(loadPlayerName()).toBe('');
	saveScore('  bob ', 5);
	saveScore('neovimmer123', 7);
	expect(loadPlayerName()).toBe('NEOVIMMER1');
	expect(loadScores().map(entry => [entry.playerName, entry.isMe])).toEqual([['NEOVIMMER1', true], ['BOB', false]]);
});

it('uses the remembered name when none is given', () => {
	saveScore(undefined, 1);
	saveScore('bob', 2);
	saveScore('  ', 3);
	expect(loadScores().map(entry => entry.playerName)).toEqual(['BOB', 'BOB', 'PLAYER']);
});

it.each(['{', '5', 'null', '[1, null, {"playerName": 1}]'])('ignores damaged storage: %s', damaged => {
	store.set('vim_arena_scores', damaged);
	expect(loadScores()).toEqual([]);
	saveScore('bob', 2);
	expect(loadScores()).toHaveLength(1);
});

it('reads as empty but refuses to save when the browser blocks storage', () => {
	const blocked = () => { throw new Error('blocked'); };
	vi.stubGlobal('localStorage', { getItem: blocked, setItem: blocked });
	expect(loadScores()).toEqual([]);
	expect(loadPlayerName()).toBe('');
	expect(() => saveScore('bob', 2)).toThrow('blocked');
});
