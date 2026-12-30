import { describe, expect, test } from 'vitest';
import { VimEngine } from './VimEngine';

function edit(keys: string[], lines: string[], row: number, col: number) {
	const engine = new VimEngine(0);
	engine.lines = [...lines];
	engine.cursorRow = row;
	engine.cursorCol = col;
	let cost = 0;
	engine.onEnergyCost = amount => { cost += amount; return true; };
	press(engine, keys);
	return { lines: engine.lines, cost, row: engine.cursorRow, col: engine.cursorCol };
}

function press(engine: VimEngine, keys: string[]) {
	for (const key of keys) {
		engine.handleKeyDown({ key } as KeyboardEvent);
		engine.handleKeyUp({ key } as KeyboardEvent);
	}
}

const TEXT = ['one two six', 'aaa bbb ccc'];

describe('delete with a motion', () => {
	test.each([
		['db stops before the cursor', ['d', 'b'], 1, 8, ['one two six', 'aaa     ccc'], 4],
		['db at column 0 removes only the last word of the row above', ['d', 'b'], 1, 0, ['one two    ', 'aaa bbb ccc'], 3],
		['dw on the last word leaves the next row alone', ['d', 'w'], 0, 8, ['one two    ', 'aaa bbb ccc'], 3],
		['dw removes the word and the space after it', ['d', 'w'], 0, 0, ['    two six', 'aaa bbb ccc'], 4],
		['d0 keeps the character under the cursor', ['d', '0'], 1, 4, ['one two six', '    bbb ccc'], 4],
		['d0 at column 0 removes nothing', ['d', '0'], 1, 0, TEXT, 0],
		['dh removes one character', ['d', 'h'], 1, 4, ['one two six', 'aaa bbb ccc'], 1],
		['dl removes one character', ['d', 'l'], 1, 4, ['one two six', 'aaa  bb ccc'], 1],
		['de includes the end of the word', ['d', 'e'], 1, 4, ['one two six', 'aaa     ccc'], 3],
		['df includes the found character', ['d', 'f', 'w'], 0, 0, ['      o six', 'aaa bbb ccc'], 6],
		['dF keeps the character under the cursor', ['d', 'F', 'n'], 0, 4, ['o   two six', 'aaa bbb ccc'], 3],
		['d$ clears to the end of the row', ['d', '$'], 1, 4, ['one two six', 'aaa        '], 7],
		['D is the same as d$', ['D'], 1, 4, ['one two six', 'aaa        '], 7],
		['C is the same as c$', ['C'], 1, 4, ['one two six', 'aaa        '], 7],
		['dj clears both rows', ['d', 'j'], 0, 4, [' '.repeat(11), ' '.repeat(11)], 22],
	])('%s', (_name, keys, row, col, expected, cost) => {
		const result = edit(keys, TEXT, row, col);
		expect(result.lines).toEqual(expected);
		expect(result.cost).toBe(cost);
	});

	test('D changes nothing when energy is refused', () => {
		const engine = new VimEngine(0);
		engine.lines = [...TEXT];
		engine.onEnergyCost = () => false;
		press(engine, ['D']);
		expect(engine.lines).toEqual(TEXT);
	});

	test('C does not enter INSERT when energy is refused', () => {
		const engine = new VimEngine(0);
		engine.lines = [...TEXT];
		engine.onEnergyCost = () => false;
		press(engine, ['C']);
		expect(engine.mode).toBe('NORMAL');
	});

	test('a delete spanning rows reports a rectangle, so enemies in it are hit', () => {
		const engine = new VimEngine(0);
		engine.lines = [...TEXT];
		engine.cursorRow = 1;
		let hit: number[] = [];
		engine.onAction = (_a, start, end) => { hit = [start.row, start.col, end.row, end.col]; };
		press(engine, ['d', 'b']);
		expect(hit).toEqual([0, 0, 1, 8]);
	});

	test('yb copies up to, not including, the cursor', () => {
		const engine = new VimEngine(0);
		engine.lines = [...TEXT];
		engine.cursorCol = 4;
		let copied: string[] = [];
		engine.onYank = pattern => { copied = pattern; };
		press(engine, ['y', 'b']);
		expect(copied).toEqual(['one ']);
	});
});

test('deleted text is reported as a cut, copied text is not', () => {
	const cuts: boolean[] = [];
	const engine = new VimEngine(0);
	engine.lines = [...TEXT];
	engine.onYank = (_pattern, _register, isCut) => cuts.push(isCut);
	press(engine, ['x', 'd', 'w', 'D', 'y', 'y']);
	expect(cuts).toEqual([true, true, true, false]);
});

test.each([[':wq', undefined], [':wq VEER', 'VEER']])('%s saves instead of quitting', (command, name) => {
	const engine = new VimEngine();
	const calls: unknown[] = [];
	engine.onQuit = () => calls.push('quit');
	engine.onSaveQuit = customName => calls.push(['save', customName]);
	press(engine, [...command, 'Enter']);
	expect(calls).toEqual([['save', name]]);
});

test('a huge count is capped so the tab does not hang', () => {
	const engine = new VimEngine();
	press(engine, [...'5000000j']);
	expect(engine.cursorRow).toBe(999);
});

test('keys held while the window loses focus are released', () => {
	const engine = new VimEngine();
	engine.handleKeyDown({ key: 'j' } as KeyboardEvent);
	engine.releaseKeys();
	const row = engine.cursorRow;
	press(engine, ['l']);
	expect(engine.cursorRow).toBe(row);
});

test('a cell far to the right is not confused with the next row', () => {
	const engine = new VimEngine();
	engine.buffer.setBackground(0, 4099, true);
	expect(engine.isBackground(1, 3)).toBe(false);
});
