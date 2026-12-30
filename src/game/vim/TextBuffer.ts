import { TextRange, CharKind, ViewportInfo } from './types';

// Wider than any column the player can reach, so two cells never share a key
const ROW_STRIDE = 1_000_000;

export function cellKey(row: number, col: number): number {
	return row * ROW_STRIDE + col;
}

export class TextBuffer {
	public lines: string[];
	public backgroundCells: Set<number>;

	constructor(initialLines: number = 30) {
		this.lines = Array(initialLines).fill('');
		this.backgroundCells = new Set();
	}

	public isBackground(row: number, col: number): boolean {
		return this.backgroundCells.has(cellKey(row, col));
	}

	public setBackground(row: number, col: number, isBg: boolean): void {
		const key = cellKey(row, col);
		if (isBg) {
			this.backgroundCells.add(key);
		} else {
			this.backgroundCells.delete(key);
		}
	}

	public ensureRow(row: number): void {
		while (this.lines.length <= row) {
			this.lines.push('');
		}
	}

	public getLine(row: number): string {
		return this.lines[row] || '';
	}

	public setLine(row: number, text: string): void {
		this.ensureRow(row);
		this.lines[row] = text;
	}

	public getLineLength(row: number): number {
		return (this.lines[row] || '').length;
	}

	public getRowCount(): number {
		return this.lines.length;
	}

	public getCharAt(row: number, col: number): string {
		const line = this.lines[row];
		if (!line || col < 0 || col >= line.length) return ' ';
		return line[col] || ' ';
	}

	public getCharKind(row: number, col: number): CharKind {
		const line = this.lines[row];
		if (!line || col < 0 || col >= line.length) return 'empty';
		const c = line[col];
		if (/\s/.test(c)) return 'whitespace';
		if (/^\w$/.test(c)) return 'word';
		return 'punctuation';
	}

	public setChar(row: number, col: number, char: string, isBg: boolean = false): void {
		this.ensureRow(row);
		let line = this.lines[row] || '';
		if (col >= line.length) {
			line = line.padEnd(col, ' ');
		}
		this.lines[row] = line.slice(0, col) + char + line.slice(col + 1);
		this.setBackground(row, col, isBg);
	}

	public deleteChars(row: number, col: number, count: number): string {
		if (row < 0 || row >= this.lines.length || count <= 0) return '';
		const line = this.lines[row] || '';
		if (col >= line.length) return '';
		const n = Math.min(count, line.length - col);
		const deleted = line.slice(col, col + n);
		for (let i = col; i < col + n; i++) {
			this.setBackground(row, i, false);
		}
		this.lines[row] = line.slice(0, col) + ' '.repeat(n) + line.slice(col + n);
		return deleted;
	}

	/** The cells a range covers, one span per row; `to` is exclusive. A viewport limits linewise ranges. */
	private getSpans(range: TextRange, viewport?: ViewportInfo): Array<{ row: number; from: number; to: number }> {
		const { start, end, isLinewise } = range;
		const spans: Array<{ row: number; from: number; to: number }> = [];
		for (let row = start.row; row <= end.row; row++) {
			let from = 0;
			let to = this.getLineLength(row);
			if (isLinewise) {
				if (viewport) {
					from = Math.max(0, viewport.startCol);
					to = Math.min(to, viewport.endCol);
				}
			} else {
				if (row === start.row) from = start.col;
				if (row === end.row) to = Math.min(to, end.col + 1);
			}
			spans.push({ row, from, to: Math.max(from, to) });
		}
		return spans;
	}

	public getRangeText(range: TextRange, viewport?: ViewportInfo): string[] {
		return this.getSpans(range, viewport).map(({ row, from, to }) => this.getLine(row).slice(from, to));
	}

	public deleteRange(range: TextRange, viewport?: ViewportInfo): void {
		for (const { row, from, to } of this.getSpans(range, viewport)) {
			this.deleteChars(row, from, to - from);
		}
	}
}
