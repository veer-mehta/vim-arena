import { describe, expect, test } from 'vitest';
import { FILE_TYPES, isFileType } from './fileTypes';
import { BOSS_WORDS, WORDS } from './words';
import { BackgroundTextSystem } from './systems/BackgroundTextSystem';
import { VimEngine } from './vim/VimEngine';

const ROWS = 60;

function write(fileType: keyof typeof FILE_TYPES) {
	const vim = new VimEngine();
	const background = new BackgroundTextSystem(vim, fileType);
	for (let cols = 40; cols <= 400; cols += 40) background.ensureVisiblePopulated(0, ROWS - 1, cols);
	const jump = (keys: string, row = 0, col = 0) => {
		vim.cursorRow = row;
		vim.cursorCol = col;
		for (const key of keys) vim.handleKeyDown({ key } as KeyboardEvent);
		return [vim.cursorRow, vim.cursorCol];
	};
	return { vim, lines: vim.lines.slice(0, ROWS), jump };
}

describe('file types', () => {
	test('csv has one word between commas, also where it was extended', () => {
		for (const line of write('csv').lines) {
			for (const cell of line.split(',').slice(0, -1)) expect(WORDS).toContain(cell);
		}
	});

	test('md has paragraphs that } can jump', () => {
		const { lines, jump } = write('md');
		const [row] = jump('}');
		expect(row).toBeGreaterThan(1);
		expect(row).toBeLessThan(8);
		expect(lines[row].trim()).toBe('');
		expect(lines.filter(line => line.trim() !== '').length).toBeGreaterThan(ROWS * 0.7);
	});

	test('js closes every bracket on its own line', () => {
		const { lines, jump } = write('js');
		lines.forEach((line, row) => {
			const [toRow, toCol] = jump('%', row);
			expect(toRow).toBe(row);
			expect(')]}').toContain(line[toCol]);
		});
	});

	test('py repeats its names, so * finds the next one close by', () => {
		const { lines, jump } = write('py');
		expect(lines.filter(line => line.startsWith('def ')).length).toBeGreaterThan(5);
		for (let row = 0; row < 40; row++) {
			if (lines[row].trim() === '') continue;
			const [toRow, toCol] = jump('*', row);
			expect(toRow - row).toBeLessThan(8);
			expect(toRow !== row || toCol > 0).toBe(true);
		}
	});

	test('only the listed extensions are file types', () => {
		expect(['txt', 'csv', 'md', 'js', 'py', 'exe', 'toString', undefined].map(isFileType)).toEqual([true, true, true, true, true, false, false, false]);
	});
});

test('bosses are everyday words, long enough to survive a while', () => {
	expect(BOSS_WORDS.length).toBeGreaterThan(100);
	for (const word of BOSS_WORDS) expect(word).toMatch(/^[a-z]{8,12}$/);
	for (const word of WORDS) expect(word).toMatch(/^[a-z]{3,7}$/);
});
