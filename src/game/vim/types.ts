export type VimMode = 'NORMAL' | 'INSERT' | 'VISUAL' | 'COMMAND';

export interface CursorPos {
	row: number;
	col: number;
}

/** `start` comes first in the text; `end` is included. `end` before `start` means an empty range. */
export interface TextRange {
	start: CursorPos;
	end: CursorPos;
	isLinewise?: boolean;
}

export type CharKind = 'whitespace' | 'word' | 'punctuation' | 'empty';

export interface ViewportInfo {
	startCol: number;
	endCol: number;
	startRow: number;
	endRow: number;
}
