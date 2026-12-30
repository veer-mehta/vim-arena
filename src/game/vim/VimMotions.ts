import { CursorPos, TextRange, ViewportInfo } from './types';
import { TextBuffer } from './TextBuffer';

const LINEWISE_MOTIONS = ['j', 'k', 'G', 'gg', '}', '{'];
const INCLUSIVE_MOTIONS = ['e', '$', 'f', 't', '%'];
const BRACKETS = '()[]{}';

export class VimMotions {
	public static moveLeft(pos: CursorPos, count: number = 1): CursorPos {
		return {
			row: pos.row,
			col: Math.max(0, pos.col - count)
		};
	}

	public static moveRight(pos: CursorPos, count: number = 1): CursorPos {
		return {
			row: pos.row,
			col: pos.col + count
		};
	}

	public static moveUp(pos: CursorPos, count: number = 1): CursorPos {
		return {
			row: Math.max(0, pos.row - count),
			col: pos.col
		};
	}

	public static moveDown(buffer: TextBuffer, pos: CursorPos, count: number = 1): CursorPos {
		const targetRow = pos.row + count;
		buffer.ensureRow(targetRow);
		return {
			row: targetRow,
			col: pos.col
		};
	}

	public static moveForwardWord(buffer: TextBuffer, pos: CursorPos, count: number = 1): CursorPos {
		let { row, col } = pos;
		for (let i = 0; i < count; i++) {
			let line = buffer.getLine(row);
			if (col >= line.length - 1) {
				if (row < buffer.getRowCount() - 1) {
					row++;
					col = 0;
					line = buffer.getLine(row);
					while (col < line.length && buffer.getCharKind(row, col) === 'whitespace') col++;
				}
				continue;
			}
			const currentKind = buffer.getCharKind(row, col);
			while (col < line.length && buffer.getCharKind(row, col) === currentKind) col++;
			while (col < line.length && buffer.getCharKind(row, col) === 'whitespace') col++;
			if (col >= line.length && row < buffer.getRowCount() - 1) {
				row++;
				col = 0;
				line = buffer.getLine(row);
				while (col < line.length && buffer.getCharKind(row, col) === 'whitespace') col++;
			}
		}
		return { row, col };
	}

	public static moveBackwardWord(buffer: TextBuffer, pos: CursorPos, count: number = 1): CursorPos {
		let { row, col } = pos;
		for (let i = 0; i < count; i++) {
			if (col <= 0) {
				if (row > 0) {
					row--;
					col = buffer.getLineLength(row);
				}
			}
			col = Math.max(0, col - 1);
			while (col > 0 && buffer.getCharKind(row, col) === 'whitespace') col--;
			const currentKind = buffer.getCharKind(row, col);
			while (col > 0 && buffer.getCharKind(row, col - 1) === currentKind) col--;
		}
		return { row, col };
	}

	public static moveEndWord(buffer: TextBuffer, pos: CursorPos, count: number = 1): CursorPos {
		let { row, col } = pos;
		for (let i = 0; i < count; i++) {
			let line = buffer.getLine(row);
			if (col >= line.length - 1) {
				if (row < buffer.getRowCount() - 1) {
					row++;
					col = 0;
					line = buffer.getLine(row);
				} else {
					continue;
				}
			} else {
				col++;
			}
			while (col < line.length - 1 && buffer.getCharKind(row, col) === 'whitespace') col++;
			const currentKind = buffer.getCharKind(row, col);
			while (col < line.length - 1 && buffer.getCharKind(row, col + 1) === currentKind) col++;
		}
		return { row, col };
	}

	public static moveLineStart(pos: CursorPos): CursorPos {
		return { row: pos.row, col: 0 };
	}

	public static moveLineFirstNonBlank(buffer: TextBuffer, pos: CursorPos): CursorPos {
		const line = buffer.getLine(pos.row);
		let c = 0;
		while (c < line.length && /\s/.test(line[c])) c++;
		return { row: pos.row, col: c };
	}

	public static moveLineEnd(buffer: TextBuffer, pos: CursorPos, viewport?: ViewportInfo): CursorPos {
		let end = Math.max(0, buffer.getLineLength(pos.row) - 1);
		if (viewport) {
			end = Math.min(end, Math.max(0, viewport.endCol - 1));
		}
		return { row: pos.row, col: end };
	}

	public static moveToTop(viewport?: ViewportInfo): CursorPos {
		return { row: viewport ? viewport.startRow : 0, col: 0 };
	}

	public static moveToMiddle(viewport?: ViewportInfo): CursorPos {
		if (!viewport) return { row: 0, col: 0 };
		return { row: Math.floor((viewport.startRow + viewport.endRow) / 2), col: 0 };
	}

	public static moveToBottom(viewport?: ViewportInfo): CursorPos {
		if (!viewport) return { row: 0, col: 0 };
		return { row: Math.max(0, viewport.endRow - 1), col: 0 };
	}

	public static moveToFirstLine(): CursorPos {
		return { row: 0, col: 0 };
	}

	public static moveToLastLine(buffer: TextBuffer, targetLine?: number): CursorPos {
		if (targetLine !== undefined && targetLine > 0) {
			const target = targetLine - 1;
			buffer.ensureRow(target);
			return { row: target, col: 0 };
		}
		let last = buffer.getRowCount() - 1;
		while (last > 0 && buffer.getLine(last).trim() === '') last--;
		return { row: Math.max(0, last), col: 0 };
	}

	public static findCharForward(buffer: TextBuffer, pos: CursorPos, char: string, count: number = 1, till: boolean = false): CursorPos | null {
		const line = buffer.getLine(pos.row);
		let found = 0;
		for (let i = pos.col + 1; i < line.length; i++) {
			if (line[i] === char && ++found === count) {
				return { row: pos.row, col: till ? Math.max(pos.col, i - 1) : i };
			}
		}
		return null;
	}

	public static findCharBackward(buffer: TextBuffer, pos: CursorPos, char: string, count: number = 1, till: boolean = false): CursorPos | null {
		const line = buffer.getLine(pos.row);
		let found = 0;
		for (let i = pos.col - 1; i >= 0; i--) {
			if (line[i] === char && ++found === count) {
				return { row: pos.row, col: till ? Math.min(pos.col, i + 1) : i };
			}
		}
		return null;
	}

	public static moveParagraph(buffer: TextBuffer, pos: CursorPos, step: 1 | -1, count: number = 1): CursorPos {
		const isEmpty = (row: number) => buffer.getLine(row).trim() === '';
		const isInside = (row: number) => row >= 0 && row < buffer.getRowCount();
		let target = pos.row;
		for (let i = 0; i < count; i++) {
			let row = target;
			while (isInside(row) && isEmpty(row)) row += step;
			while (isInside(row) && !isEmpty(row)) row += step;
			if (!isInside(row)) break;
			target = row;
		}
		return { row: target, col: pos.col };
	}

	public static moveToMatchingBracket(buffer: TextBuffer, pos: CursorPos): CursorPos {
		const line = buffer.getLine(pos.row);
		let col = pos.col;
		while (col < line.length && !BRACKETS.includes(line[col])) col++;
		if (col >= line.length) return pos;

		const kind = BRACKETS.indexOf(line[col]);
		const step = kind % 2 === 0 ? 1 : -1;
		const [open, close] = [BRACKETS[kind], BRACKETS[kind + step]];
		let depth = 0;
		for (let row = pos.row; row >= 0 && row < buffer.getRowCount(); row += step) {
			const text = buffer.getLine(row);
			if (row !== pos.row) col = step === 1 ? 0 : text.length - 1;
			for (; col >= 0 && col < text.length; col += step) {
				if (text[col] === open) depth++;
				else if (text[col] === close && --depth === 0) return { row, col };
			}
		}
		return pos;
	}

	public static moveToSameWord(buffer: TextBuffer, pos: CursorPos, step: 1 | -1, count: number = 1, viewport?: ViewportInfo): CursorPos {
		const getWords = (row: number) => Array.from(buffer.getLine(row).matchAll(/\w+/g));
		const current = getWords(pos.row).find(match => match.index + match[0].length > pos.col);
		if (!current) return pos;

		let target = { row: pos.row, col: current.index };
		let found = 0;
		for (let row = pos.row; row >= 0 && row < buffer.getRowCount(); row += step) {
			const matches = getWords(row).filter(({ 0: text, index }) =>
				text === current[0] &&
				(row !== pos.row || (index - current.index) * step > 0) &&
				(!viewport || (index >= viewport.startCol && index < viewport.endCol))
			);
			if (step === -1) matches.reverse();
			for (const { index } of matches) {
				target = { row, col: index };
				if (++found === count) return target;
			}
		}
		return found > 0 ? target : pos;
	}

	public static getMotionRange(startPos: CursorPos, endPos: CursorPos, motionKey: string): TextRange {
		if (motionKey === '$' && endPos.col < startPos.col) endPos = startPos;

		const isForward = startPos.row < endPos.row || (startPos.row === endPos.row && startPos.col <= endPos.col);
		const start = isForward ? startPos : endPos;
		const end = isForward ? endPos : startPos;
		if (LINEWISE_MOTIONS.includes(motionKey)) return { start, end, isLinewise: true };
		if (INCLUSIVE_MOTIONS.includes(motionKey)) return { start, end };
		return { start, end: { row: end.row, col: end.col - 1 } };
	}
}
