import { VimMode, CursorPos, TextRange, ViewportInfo } from './types';
import { TextBuffer } from './TextBuffer';
import { VimMotions } from './VimMotions';

export type { VimMode, CursorPos, TextRange, ViewportInfo };
export { TextBuffer } from './TextBuffer';
export { VimMotions } from './VimMotions';

// shortcut: Vim has no limit, but every row and column reached is filled with text
const MAX_COUNT = 999;

// The keyboard's own repeat starts late and is slow, so held movement keys are repeated here
const REPEAT_DELAY_MS = 180;
const REPEAT_INTERVAL_MS = 25;
const MOVEMENT_KEYS: Record<string, 'h' | 'j' | 'k' | 'l'> = {
	h: 'h', j: 'j', k: 'k', l: 'l', ArrowLeft: 'h', ArrowDown: 'j', ArrowUp: 'k', ArrowRight: 'l'
};
const MODIFIER_KEYS = ['Shift', 'Control', 'Alt', 'AltGraph', 'Meta', 'CapsLock'];

export class VimEngine {
	public buffer: TextBuffer;

	public cursorCol: number = 0;
	public cursorRow: number = 0;
	public mode: VimMode = 'NORMAL';
	public commandCount: number = 0;
	public pendingOperator: 'd' | 'y' | 'c' | null = null;
	public pendingAction: 'r' | 'f' | 'F' | 't' | 'T' | 'g' | null = null;
	public visualStart: CursorPos | null = null;
	public commandBuffer: string = '';
	public pendingRegister: string | null = null;

	// Movement keys being held; two at once move diagonally
	private heldKeys: Set<string> = new Set();
	private repeatIn: number = 0;

	// Direct references for compatibility
	public get lines(): string[] {
		return this.buffer.lines;
	}
	public set lines(newLines: string[]) {
		this.buffer.lines = newLines;
	}

	// External Callbacks & Hooks
	public getViewport?: () => ViewportInfo;
	public onUltimate?: () => void;
	public onRenderRow?: (row: number) => void;
	public onRenderAll?: () => void;
	public onCursorMoved?: () => void;
	/** The command being typed, or the keys waiting for the rest of a command. */
	public onStatusUpdate?: (status: string) => void;
	public onPaste?: (row: number, col: number, register: string) => void;
	/** `isCut` is true when the text was removed from the buffer rather than copied. */
	public onYank?: (pattern: string[], register: string, isCut: boolean) => void;
	public onQuit?: () => void;
	public onSaveQuit?: (name?: string) => void;
	public onLeaderboard?: () => void;
	public onUnknownCommand?: (command: string) => void;

	// Combat & Educational hooks
	public onAction?: (action: 'delete' | 'change' | 'yank', start: CursorPos, end: CursorPos) => void;
	public onMotion?: (type: string, from: CursorPos, to: CursorPos) => void;
	public onSearch?: (query: string) => void;
	public onEnergyCost?: (amount: number) => boolean;

	constructor(initialLines: number = 30) {
		this.buffer = new TextBuffer(initialLines);
	}

	public isBackground(row: number, col: number): boolean {
		return this.buffer.isBackground(row, col);
	}

	public setChar(col: number, row: number, char: string): void {
		this.buffer.setChar(row, col, char, false);
		this.onRenderRow?.(row);
	}

	public handleKeyDown(event: KeyboardEvent): void {
		// AltGr reports Ctrl and Alt together and types a character, so it is not a shortcut
		if (event.metaKey || (event.ctrlKey && !event.altKey)) {
			this.releaseKeys();
			return;
		}
		// Shift arrives as a key of its own and must not cancel the d of d$
		if (MODIFIER_KEYS.includes(event.key)) return;

		const isMovement = event.key in MOVEMENT_KEYS;
		if (!isMovement) this.releaseKeys();

		if (event.key === 'Escape') {
			this.pendingOperator = null;
			this.pendingAction = null;
			this.commandCount = 0;
			this.pendingRegister = null;
			this.setMode('NORMAL');
			this.triggerCursorMoved();
			return;
		}

		// Arrow keys work in every mode
		if (isMovement && event.key.length > 1) {
			if (event.repeat) return;
			this.holdKey(event.key);
			this.moveCursor(this.heldDirections());
			return;
		}

		if (this.mode === 'INSERT') {
			this.handleInsertMode(event);
			return;
		}
		if (this.mode === 'COMMAND') {
			this.handleCommandMode(event);
			return;
		}

		// The l of fl or "l is an argument, not a movement
		if (isMovement && !this.pendingAction && this.pendingRegister !== '"') {
			if (event.repeat) return;
			if (!this.pendingOperator) this.holdKey(event.key);
		}
		this.handleNormalOrVisualMode(event);
	}

	public handleKeyUp(event: KeyboardEvent): void {
		// With Shift down, letting go of l is reported as L
		this.heldKeys.delete(event.key.length === 1 ? event.key.toLowerCase() : event.key);
	}

	/** Call when the window loses focus: key-up events are not delivered then. */
	public releaseKeys(): void {
		this.heldKeys.clear();
	}

	/** Call every frame: keeps the cursor moving while a movement key is held. */
	public update(delta: number): void {
		if (this.heldKeys.size === 0) return;
		this.repeatIn -= delta;
		while (this.repeatIn <= 0) {
			this.repeatIn += REPEAT_INTERVAL_MS;
			this.moveCursor(this.heldDirections());
		}
	}

	private holdKey(key: string): void {
		if (this.heldKeys.size === 0) this.repeatIn = REPEAT_DELAY_MS;
		this.heldKeys.add(key);
	}

	private heldDirections(): Set<string> {
		return new Set(Array.from(this.heldKeys, key => MOVEMENT_KEYS[key]));
	}

	private moveCursor(directions: Set<string>): void {
		const from = { row: this.cursorRow, col: this.cursorCol };
		const to = this.getMoveTarget(from, directions, 1);
		this.cursorRow = to.row;
		this.cursorCol = to.col;
		// Only hjkl hit enemies on the way; arrow keys just move
		const letter = Array.from(this.heldKeys).find(key => key.length === 1);
		if (letter) this.onMotion?.(letter, from, to);
		this.triggerCursorMoved();
	}

	private getMoveTarget(from: CursorPos, directions: Set<string>, count: number): CursorPos {
		let pos = { ...from };
		if (directions.has('h')) pos = VimMotions.moveLeft(this.buffer, pos, count);
		if (directions.has('l')) pos = VimMotions.moveRight(this.buffer, pos, count);
		if (directions.has('k')) pos = VimMotions.moveUp(this.buffer, pos, count);
		if (directions.has('j')) pos = VimMotions.moveDown(this.buffer, pos, count);
		return pos;
	}

	private handleInsertMode(event: KeyboardEvent): void {
		if (event.key === 'Enter') {
			this.cursorRow++;
			this.buffer.ensureRow(this.cursorRow);
		} else if (event.key === 'Backspace') {
			if (this.cursorCol > 0) {
				this.buffer.deleteChars(this.cursorRow, this.cursorCol - 1, 1);
				this.cursorCol--;
				this.onRenderRow?.(this.cursorRow);
			}
		} else if (event.key.length === 1) {
			this.buffer.setChar(this.cursorRow, this.cursorCol, event.key, false);
			this.cursorCol++;
			this.onRenderRow?.(this.cursorRow);
		}
		this.triggerCursorMoved();
	}

	private handleCommandMode(event: KeyboardEvent): void {
		if (event.key === 'Enter') {
			const cmd = this.commandBuffer;
			const saveQuit = /^:wq(?:\s+(.+))?$/.exec(cmd.trimEnd());
			let isUnknown = false;

			if (cmd === ':ultimate' || cmd === ':ult') this.onUltimate?.();
			else if (saveQuit) this.onSaveQuit?.(saveQuit[1]);
			else if (cmd === ':q!' || cmd === ':q' || cmd === ':db') this.onQuit?.();
			else if (cmd === ':lb') this.onLeaderboard?.();
			else if (cmd.startsWith('/')) {
				this.onSearch?.(cmd.substring(1));
			}
			else isUnknown = cmd.length > 1;

			this.commandBuffer = '';
			this.setMode('NORMAL');
			// Last, so a message about it is not replaced by the new status
			if (isUnknown) this.onUnknownCommand?.(cmd);
		} else if (event.key === 'Backspace') {
			this.commandBuffer = this.commandBuffer.slice(0, -1);
			if (this.commandBuffer.length === 0) {
				this.setMode('NORMAL');
			} else {
				this.updateStatusBar();
			}
		} else if (event.key.length === 1) {
			this.commandBuffer += event.key;
			this.updateStatusBar();
		}
	}

	private handleNormalOrVisualMode(event: KeyboardEvent): void {
		const key = event.key;

		// 1. Register selection ("a, "s, "r, "p, "b, etc.)
		if (this.pendingRegister === '"') {
			if (/^[a-zA-Z0-9]$/.test(key)) {
				this.pendingRegister = key.toLowerCase();
				this.updateStatusBar();
				return;
			} else {
				this.pendingRegister = null;
			}
		}

		if (key === '"') {
			this.pendingRegister = '"';
			this.updateStatusBar();
			return;
		}

		// 2. Pending Single-Char Actions (r, f, F, t, T, g)
		if (this.pendingAction === 'r') {
			if (key.length === 1) {
				const count = this.commandCount || 1;
				const limit = Math.min(count, this.buffer.getLineLength(this.cursorRow) - this.cursorCol);
				for (let i = 0; i < limit; i++) {
					this.buffer.setChar(this.cursorRow, this.cursorCol + i, key, false);
				}
				this.onRenderRow?.(this.cursorRow);
			}
			this.pendingAction = null;
			this.commandCount = 0;
			this.updateStatusBar();
			this.triggerCursorMoved();
			return;
		}

		if (this.pendingAction === 'g') {
			if (key === 'g') {
				const startPos = { row: this.cursorRow, col: this.cursorCol };
				const targetPos = this.commandCount > 0
					? VimMotions.moveToLastLine(this.buffer, this.commandCount)
					: VimMotions.moveToFirstLine();
				if (this.pendingOperator) {
					this.executeOperatorWithMotion('gg', startPos, targetPos);
				} else {
					this.cursorRow = targetPos.row;
					this.cursorCol = targetPos.col;
					this.onMotion?.('gg', startPos, targetPos);
				}
			}
			this.pendingAction = null;
			this.commandCount = 0;
			this.updateStatusBar();
			this.triggerCursorMoved();
			return;
		}

		if (this.pendingAction && ['f', 'F', 't', 'T'].includes(this.pendingAction)) {
			if (key.length === 1) {
				const count = this.commandCount || 1;
				const action = this.pendingAction;
				const till = action === 't' || action === 'T';
				const startPos = { row: this.cursorRow, col: this.cursorCol };
				let targetPos: CursorPos | null = null;

				if (action === 'f' || action === 't') {
					targetPos = VimMotions.findCharForward(this.buffer, startPos, key, count, till);
				} else {
					targetPos = VimMotions.findCharBackward(this.buffer, startPos, key, count, till);
				}

				if (targetPos) {
					if (this.pendingOperator) {
						this.executeOperatorWithMotion(action, startPos, targetPos);
					} else {
						this.cursorCol = targetPos.col;
						this.cursorRow = targetPos.row;
						this.onMotion?.(action, startPos, targetPos);
					}
				}
			}
			this.pendingAction = null;
			this.commandCount = 0;
			this.updateStatusBar();
			this.triggerCursorMoved();
			return;
		}

		// 3. Number prefix (commandCount)
		if (/^[0-9]$/.test(key)) {
			if (this.commandCount === 0 && key === '0') {
				// '0' is move to column 0 motion
				const startPos = { row: this.cursorRow, col: this.cursorCol };
				const targetPos = VimMotions.moveLineStart(startPos);
				if (this.pendingOperator) {
					this.executeOperatorWithMotion('0', startPos, targetPos);
				} else {
					this.cursorCol = targetPos.col;
					this.onMotion?.('0', startPos, targetPos);
				}
				this.updateStatusBar();
				this.triggerCursorMoved();
				return;
			} else {
				this.commandCount = Math.min(MAX_COUNT, this.commandCount * 10 + parseInt(key, 10));
				this.updateStatusBar();
				return;
			}
		}

		const count = this.commandCount || 1;
		let clearState = true;

		switch (key) {
			// Mode Switches & Commands
			case ':':
			case '/':
				this.setMode('COMMAND');
				this.commandBuffer = key;
				clearState = false;
				break;

			case 'i':
				this.setMode('INSERT');
				break;

			case 'v':
				this.setMode(this.mode === 'VISUAL' ? 'NORMAL' : 'VISUAL');
				break;

			case 'I': {
				const pos = VimMotions.moveLineFirstNonBlank(this.buffer, { row: this.cursorRow, col: this.cursorCol });
				this.cursorCol = pos.col;
				this.setMode('INSERT');
				break;
			}

			case 'a':
				this.cursorCol++;
				this.setMode('INSERT');
				break;

			case 'A':
				this.cursorCol = this.buffer.getLineLength(this.cursorRow);
				this.setMode('INSERT');
				break;

			case 'O':
				this.cursorRow = Math.max(0, this.cursorRow - count);
				this.cursorCol = 0;
				this.setMode('INSERT');
				break;

			case 'o':
				this.cursorRow += count;
				this.buffer.ensureRow(this.cursorRow);
				this.cursorCol = 0;
				this.setMode('INSERT');
				break;

			// Quick single-character deletions / replacements
			case 'x': {
				const deleted = this.buffer.deleteChars(this.cursorRow, this.cursorCol, count);
				if (deleted.length > 0) {
					this.onYank?.([deleted], this.pendingRegister || '"', true);
					this.onRenderRow?.(this.cursorRow);
				}
				break;
			}

			case 's': {
				const deleted = this.buffer.deleteChars(this.cursorRow, this.cursorCol, count);
				if (deleted.length > 0) {
					this.onYank?.([deleted], this.pendingRegister || '"', true);
					this.onRenderRow?.(this.cursorRow);
				}
				this.setMode('INSERT');
				break;
			}

			case 'r':
				this.pendingAction = 'r';
				clearState = false;
				break;

			case 'f':
			case 'F':
			case 't':
			case 'T':
				this.pendingAction = key;
				clearState = false;
				break;

			case 'g':
				this.pendingAction = 'g';
				clearState = false;
				break;

			case 'G': {
				const startPos = { row: this.cursorRow, col: this.cursorCol };
				const targetPos = VimMotions.moveToLastLine(this.buffer, this.commandCount > 0 ? this.commandCount : undefined);
				if (this.pendingOperator) {
					this.executeOperatorWithMotion('G', startPos, targetPos);
				} else {
					this.cursorRow = targetPos.row;
					this.cursorCol = targetPos.col;
					this.onMotion?.('G', startPos, targetPos);
				}
				break;
			}

			case '^': {
				const startPos = { row: this.cursorRow, col: this.cursorCol };
				const targetPos = VimMotions.moveLineFirstNonBlank(this.buffer, startPos);
				if (this.pendingOperator) {
					this.executeOperatorWithMotion('^', startPos, targetPos);
				} else {
					this.cursorCol = targetPos.col;
					this.onMotion?.('^', startPos, targetPos);
				}
				break;
			}

			case 'D':
			case 'C': {
				const startPos = { row: this.cursorRow, col: this.cursorCol };
				this.pendingOperator = key === 'D' ? 'd' : 'c';
				this.executeOperatorWithMotion('$', startPos, VimMotions.moveLineEnd(this.buffer, startPos, this.getViewport?.()));
				break;
			}

			case 'H': {
				const viewport = this.getViewport ? this.getViewport() : undefined;
				this.cursorRow = VimMotions.moveToTop(viewport).row;
				break;
			}
			case 'M': {
				const viewport = this.getViewport ? this.getViewport() : undefined;
				this.cursorRow = VimMotions.moveToMiddle(viewport).row;
				break;
			}
			case 'L': {
				const viewport = this.getViewport ? this.getViewport() : undefined;
				this.cursorRow = VimMotions.moveToBottom(viewport).row;
				break;
			}

			// Operators: d, c, y
			case 'd':
			case 'c':
			case 'y':
				if (this.mode === 'VISUAL' && this.visualStart) {
					this.executeOperatorOnVisual(key);
				} else if (this.pendingOperator === key) {
					// Repeated operator: dd, cc, yy
					this.executeLinewiseOperator(key, count);
				} else {
					this.pendingOperator = key;
					clearState = false;
				}
				break;

			// Pasting: p, P
			case 'p':
				this.onPaste?.(this.cursorRow, this.cursorCol + 1, this.pendingRegister || '"');
				this.pendingRegister = null;
				this.updateStatusBar();
				break;

			case 'P':
				this.onPaste?.(this.cursorRow, this.cursorCol, this.pendingRegister || '"');
				this.pendingRegister = null;
				this.updateStatusBar();
				break;

			// Standard Motions: hjkl, w, b, e, $
			case 'h':
			case 'j':
			case 'k':
			case 'l':
			case 'w':
			case 'b':
			case 'e':
			case '$': {
				const startPos = { row: this.cursorRow, col: this.cursorCol };
				let targetPos = { ...startPos };
				const viewport = this.getViewport ? this.getViewport() : undefined;

				if ('hjkl'.includes(key)) {
					targetPos = this.getMoveTarget(targetPos, this.heldDirections().add(key), count);
				} else if (key === 'w') {
					targetPos = VimMotions.moveForwardWord(this.buffer, targetPos, count);
				} else if (key === 'b') {
					targetPos = VimMotions.moveBackwardWord(this.buffer, targetPos, count);
				} else if (key === 'e') {
					targetPos = VimMotions.moveEndWord(this.buffer, targetPos, count);
				} else if (key === '$') {
					targetPos = VimMotions.moveLineEnd(this.buffer, targetPos, viewport);
				}

				if (this.pendingOperator) {
					this.executeOperatorWithMotion(key, startPos, targetPos);
				} else {
					this.cursorRow = targetPos.row;
					this.cursorCol = targetPos.col;
					this.onMotion?.(key, startPos, targetPos);
				}
				break;
			}
		}

		if (clearState) {
			this.commandCount = 0;
			this.pendingOperator = null;
			this.pendingAction = null;
			this.updateStatusBar();
		}

		this.triggerCursorMoved();
		this.updateStatusBar();
	}

	private executeOperatorOnVisual(operator: 'd' | 'c' | 'y'): void {
		if (!this.visualStart) return;
		const range: TextRange = {
			start: { ...this.visualStart },
			end: { row: this.cursorRow, col: this.cursorCol },
			isLinewise: false
		};

		const sr = Math.min(range.start.row, range.end.row);
		const er = Math.max(range.start.row, range.end.row);
		const sc = Math.min(range.start.col, range.end.col);
		const ec = Math.max(range.start.col, range.end.col);

		const pattern: string[] = [];
		for (let r = sr; r <= er; r++) {
			const line = (this.buffer.getLine(r) || '').padEnd(ec + 1, ' ');
			pattern.push(line.slice(sc, ec + 1));
		}

		const register = this.pendingRegister || '"';
		this.pendingRegister = null;
		this.pendingOperator = null;
		this.commandCount = 0;
		if (operator !== 'y' && !this.payForDeleting(pattern)) return;
		this.onYank?.(pattern, register, operator !== 'y');

		if (operator === 'd' || operator === 'c') {
			for (let r = sr; r <= er; r++) {
				const line = this.buffer.getLine(r);
				if (sc < line.length) {
					const n = Math.max(0, Math.min(ec + 1, line.length) - sc);
					if (n > 0) {
						for (let c = sc; c < sc + n; c++) this.buffer.setBackground(r, c, false);
						this.buffer.setLine(r, line.slice(0, sc) + ' '.repeat(n) + line.slice(sc + n));
					}
				}
			}
			this.onRenderAll?.();
			this.onAction?.(operator === 'c' ? 'change' : 'delete', { row: sr, col: sc }, { row: er, col: ec });
			this.cursorRow = sr;
			this.cursorCol = sc;
			this.setMode(operator === 'c' ? 'INSERT' : 'NORMAL');
		} else {
			this.setMode('NORMAL');
		}
	}

	/** Deleting costs 1 energy per character, blanks included, so clearing an empty row is no free attack. Returns false if there is not enough. */
	private payForDeleting(text: string[]): boolean {
		const cost = text.reduce((sum, line) => sum + line.length, 0);
		return !this.onEnergyCost || this.onEnergyCost(cost);
	}

	private executeLinewiseOperator(operator: 'd' | 'c' | 'y', count: number): void {
		const range: TextRange = {
			start: { row: this.cursorRow, col: 0 },
			end: { row: this.cursorRow + count - 1, col: 0 },
			isLinewise: true
		};
		if (this.applyOperator(operator, range) && operator === 'c') {
			this.cursorCol = 0;
		}
	}

	private executeOperatorWithMotion(motionKey: string, startPos: CursorPos, targetPos: CursorPos): void {
		if (!this.pendingOperator) return;
		const operator = this.pendingOperator;
		const range = VimMotions.getMotionRange(startPos, targetPos, motionKey);
		if (this.applyOperator(operator, range, startPos, targetPos) && operator !== 'y') {
			this.cursorRow = range.start.row;
			this.cursorCol = range.isLinewise ? startPos.col : range.start.col;
		}
	}

	/** Runs d, c or y on a range; enemies between the two corners, or on whole rows, are hit. Returns false if energy ran out. */
	private applyOperator(
		operator: 'd' | 'c' | 'y', range: TextRange, from: CursorPos = range.start, to: CursorPos = range.end
	): boolean {
		// Whole rows are endless, so only their visible part is used
		const viewport = range.isLinewise ? this.getViewport?.() : undefined;
		const register = this.pendingRegister || '"';
		this.pendingRegister = null;
		this.pendingOperator = null;
		this.commandCount = 0;

		const text = this.buffer.getRangeText(range, viewport);
		if (operator === 'y') {
			this.onYank?.(text, register, false);
			return true;
		}

		if (!this.payForDeleting(text)) return false;

		this.buffer.deleteRange(range, viewport);
		if (operator === 'd') this.onYank?.(text, register, true);
		const cols = viewport ? [viewport.startCol, viewport.endCol] : [from.col, to.col];
		this.onAction?.(
			operator === 'c' ? 'change' : 'delete',
			{ row: range.start.row, col: Math.min(...cols) },
			{ row: range.end.row, col: Math.max(...cols) }
		);
		this.onRenderAll?.();
		if (operator === 'c') this.setMode('INSERT');
		return true;
	}

	public setMode(newMode: VimMode): void {
		this.mode = newMode;
		this.visualStart = newMode === 'VISUAL' ? { col: this.cursorCol, row: this.cursorRow } : null;
		this.updateStatusBar();
	}

	public updateStatusBar(): void {
		let status = this.commandBuffer;
		if (this.mode !== 'COMMAND') {
			status = this.commandCount > 0 ? String(this.commandCount) : '';
			if (this.pendingRegister === '"') status += '" + s r p b';
			else if (this.pendingRegister) status += `"${this.pendingRegister} + p`;
			status += this.pendingOperator ?? '';
		}
		this.onStatusUpdate?.(status);
	}

	public triggerCursorMoved(): void {
		this.onCursorMoved?.();
		this.updateStatusBar();
	}
}
