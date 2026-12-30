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

describe('motions for each file type', () => {
	const CSV = ['one,two,six,ten'];
	const MD = ['aaa', 'bbb', '   ', 'ccc', 'ddd', '', 'eee'];
	const JS = ['open(one[two], six);', 'if (one) {', '  two();', '}'];
	const PY = ['def one(two):', '    six = two', '    two_b = one'];

	test.each([
		['f, then ; goes from comma to comma', CSV, ['f', ',', ';'], 0, 0, 0, 7],
		['a count works with ;', CSV, ['f', ',', '2', ';'], 0, 0, 0, 11],
		['; stays when there is no further match', CSV, ['f', ',', ';', ';', ';'], 0, 0, 0, 11],
		[', repeats in the other direction', CSV, ['f', ',', ';', ','], 0, 0, 0, 3],
		['; repeats F to the left', CSV, ['F', ',', ';'], 0, 14, 0, 7],
		['t then ; does not get stuck before the same comma', CSV, ['t', ',', ';'], 0, 0, 0, 6],
		['; does nothing before the first f', CSV, [';'], 0, 2, 0, 2],
		['} goes to the next empty line', MD, ['}'], 0, 1, 2, 1],
		['} again skips to the end of the next paragraph', MD, ['}', '}'], 0, 1, 5, 1],
		['2} jumps two paragraphs', MD, ['2', '}'], 0, 1, 5, 1],
		['} stays when no empty line follows', MD, ['}'], 6, 1, 6, 1],
		['{ goes back to the empty line above', MD, ['{'], 4, 2, 2, 2],
		['{ stays when no empty line is above', MD, ['{'], 1, 1, 1, 1],
		['% finds the first bracket and goes to its match', JS, ['%'], 0, 0, 0, 18],
		['% goes back from a closing bracket', JS, ['%'], 0, 12, 0, 8],
		['% skips nested pairs', JS, ['%'], 0, 18, 0, 4],
		['% matches across lines', JS, ['%'], 1, 9, 3, 0],
		['% stays without a bracket', PY, ['%'], 2, 0, 2, 0],
		['* goes to the next copy of the word', PY, ['*'], 0, 9, 1, 10],
		['* only matches whole words', PY, ['*'], 1, 10, 1, 10],
		['* uses the next word when the cursor is on a space', PY, ['*'], 0, 3, 2, 12],
		['# goes to the copy before', PY, ['#'], 2, 13, 0, 4],
	])('%s', (_name, lines, keys, row, col, toRow, toCol) => {
		const result = edit(keys, lines, row, col);
		expect([result.row, result.col]).toEqual([toRow, toCol]);
		expect(result.lines).toEqual(lines);
	});

	test('they work with d', () => {
		expect(edit(['d', '%'], JS, 0, 4).lines[0]).toBe('open               ;');
		expect(edit(['f', ',', 'd', ';'], CSV, 0, 0).lines[0]).toBe('one     six,ten');
		expect(edit(['d', '}'], MD, 0, 0).lines.slice(0, 4)).toEqual(['   ', '   ', '   ', 'ccc']);
	});

	test('* ignores copies outside the visible columns', () => {
		const engine = new VimEngine(0);
		engine.lines = [`one${' '.repeat(97)}one`, 'one'];
		engine.getViewport = () => ({ startCol: 0, endCol: 50, startRow: 0, endRow: 40 });
		press(engine, ['*']);
		expect([engine.cursorRow, engine.cursorCol]).toEqual([1, 0]);
	});

	test('holding }, { or % jumps only once', () => {
		const engine = new VimEngine(0);
		engine.lines = [...MD];
		for (const repeat of [false, true, true]) engine.handleKeyDown({ key: '}', repeat } as KeyboardEvent);
		expect(engine.cursorRow).toBe(2);
	});
});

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

describe('holding a movement key', () => {
	const hold = (key: string, ms: number) => {
		const engine = new VimEngine();
		engine.handleKeyDown({ key } as KeyboardEvent);
		for (let t = 0; t < ms; t += 10) engine.update(10);
		return engine;
	};

	test('a tap moves one cell', () => expect(hold('l', 100).cursorCol).toBe(1));
	test('holding for half a second moves many cells', () => expect(hold('l', 500).cursorCol).toBeGreaterThan(10));

	test('the slow repeat of the keyboard is ignored', () => {
		const engine = hold('l', 0);
		engine.handleKeyDown({ key: 'l', repeat: true } as KeyboardEvent);
		expect(engine.cursorCol).toBe(1);
	});

	test('releasing the key stops the cursor', () => {
		const engine = hold('l', 500);
		const col = engine.cursorCol;
		engine.handleKeyUp({ key: 'l' } as KeyboardEvent);
		engine.update(500);
		expect(engine.cursorCol).toBe(col);
	});

	test('a held key used as an argument, as in fl, does not move the cursor', () => {
		const engine = new VimEngine();
		engine.handleKeyDown({ key: 'f' } as KeyboardEvent);
		engine.handleKeyDown({ key: 'l' } as KeyboardEvent);
		engine.update(500);
		expect(engine.cursorCol).toBe(0);
	});
});

describe('modifier keys', () => {
	const type = (line: string, ...events: Array<Partial<KeyboardEvent>>) => {
		const engine = new VimEngine();
		engine.lines[0] = line;
		for (const event of events) engine.handleKeyDown(event as KeyboardEvent);
		return engine;
	};
	const shift = { key: 'Shift', shiftKey: true };

	test('pressing Shift for $ does not cancel d', () => {
		expect(type('abc def', { key: 'd' }, shift, { key: '$', shiftKey: true }).lines[0].trim()).toBe('');
	});
	test('pressing Shift for a capital letter does not cancel r', () => {
		expect(type('abc', { key: 'r' }, shift, { key: 'X', shiftKey: true }).lines[0]).toBe('Xbc');
	});
	test('pressing Shift for G keeps the count', () => {
		expect(type('', { key: '3' }, shift, { key: 'G', shiftKey: true }).cursorRow).toBe(2);
	});
	test('characters typed with AltGr are inserted', () => {
		expect(type('', { key: 'i' }, { key: '[', ctrlKey: true, altKey: true }).lines[0]).toBe('[');
	});
	test('browser shortcuts do nothing', () => {
		expect(type('abc', { key: 'x', ctrlKey: true }, { key: 'x', metaKey: true }).lines[0]).toBe('abc');
	});
	test('letting go of l while Shift is down still stops the cursor', () => {
		const engine = type('', { key: 'l' }, shift);
		engine.handleKeyUp({ key: 'L' } as KeyboardEvent);
		engine.update(500);
		expect(engine.cursorCol).toBe(1);
	});
});

test('5gg goes to line 5, as 5G does', () => {
	const engine = new VimEngine();
	for (const key of ['5', 'g', 'g']) engine.handleKeyDown({ key } as KeyboardEvent);
	expect(engine.cursorRow).toBe(4);
});

test(':q leaves the game, as :q! does', () => {
	const engine = new VimEngine();
	let quits = 0;
	engine.onQuit = () => { quits++; };
	for (const key of [':', 'q', 'Enter']) engine.handleKeyDown({ key } as KeyboardEvent);
	expect(quits).toBe(1);
});
