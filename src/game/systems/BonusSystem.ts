import type { GameObjects, Scene } from 'phaser';
import { GameState } from '../GameState';
import { playSound } from '../sound';
import { addGridText } from '../text';
import { VimEngine } from '../vim/VimEngine';

export const BONUS_ENERGY = 20;
const PAUSE_MS = 9_000;
const LIFETIME_MS = 11_000;
const BLINK_MS = 3_000;
/** Closer words would be no challenge. */
const MIN_DISTANCE = 10;

interface Word { row: number; col: number; text: string }

/** Now and then a word turns to gold. Deleting it before it fades gives energy. */
export class BonusSystem {
	/** Off in the tutorial, which places a word itself; that one does not fade. */
	public spawnEnabled: boolean = true;
	public word: Word | null = null;

	private timeLeft: number = PAUSE_MS;
	private overlay: GameObjects.Text | null = null;

	constructor(
		private scene: Scene, private vim: VimEngine, private gameState: GameState,
		private gutterWidth: number, private fontWidth: number, private fontHeight: number
	) {}

	update(delta: number): void {
		if (this.word) {
			const { row, col, text } = this.word;
			if ((this.vim.lines[row] ?? '').slice(col, col + text.length).trim() === '') {
				this.gameState.energy += BONUS_ENERGY;
				this.gameState.goldWords += 1;
				playSound('gold');
				this.remove();
				return;
			}
		}
		if (!this.spawnEnabled) return;

		this.timeLeft -= delta;
		if (this.word) {
			if (this.timeLeft < BLINK_MS) this.overlay?.setAlpha(Math.floor(this.timeLeft / 250) % 2 === 0 ? 1 : 0.35);
			if (this.timeLeft <= 0) this.remove();
		} else if (this.timeLeft <= 0) {
			const word = this.findWord();
			if (word) this.place(word);
		}
	}

	place(word: Word): void {
		this.remove();
		this.word = word;
		this.timeLeft = LIFETIME_MS;
		const x = this.gutterWidth + word.col * this.fontWidth;
		this.overlay = addGridText(this.scene, x, word.row * this.fontHeight, word.text, '#e6b800', this.fontHeight).setDepth(8);
	}

	remove(): void {
		this.overlay?.destroy();
		this.overlay = null;
		this.word = null;
		this.timeLeft = PAUSE_MS;
	}

	/** A random background word in view, or null if this row has none that fits. */
	private findWord(): Word | null {
		const view = this.vim.getViewport?.();
		if (!view) return null;
		const row = view.startRow + Math.floor(Math.random() * (view.endRow - view.startRow));
		const words = Array.from((this.vim.lines[row] ?? '').matchAll(/\S+/g), match => ({ row, col: match.index, text: match[0] }))
			.filter(({ col, text }) =>
				col >= view.startCol && col + text.length <= view.endCol &&
				Math.abs(row - this.vim.cursorRow) + Math.abs(col - this.vim.cursorCol) >= MIN_DISTANCE &&
				[...text].every((_, i) => this.vim.isBackground(row, col + i))
			);
		return words[Math.floor(Math.random() * words.length)] ?? null;
	}
}
