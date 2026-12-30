export type VimMode = 'NORMAL' | 'INSERT' | 'VISUAL' | 'COMMAND';

export interface CursorPos {
	row: number;
	col: number;
}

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
