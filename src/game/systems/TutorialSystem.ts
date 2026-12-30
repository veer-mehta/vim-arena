import type { GameObjects, Scene } from 'phaser';
import { THEMES } from '../../context/ThemeContext';
import { GameState } from '../GameState';
import { Enemy } from '../entities/Enemy';
import { textStyle } from '../text';
import { playSound } from '../sound';
import { VimMotions } from '../vim/VimMotions';
import { VimEngine } from '../vim/VimEngine';
import { BonusSystem } from './BonusSystem';
import { EnemySystem } from './EnemySystem';
import { TowerSystem } from './TowerSystem';

const PANEL_WIDTH = 760;
export const PANEL_HEIGHT = 200;
const PADDING = 20;
const NEXT_STEP_DELAY_MS = 1000;
const FADE_MS = 250;
const KEY_SIZE = 28;
const DOT_SIZE = 8;
const YELLOW = 0xe6b800;
const GREY = 0x333333;
const COMBO_GOAL = 4;
const BOSS_WORD = 'deadlock';

interface Cell { row: number; col: number }

interface Box { x: number; y: number; width: number; height: number }

/** Keys pressed one after the other, and what they do. */
type KeyHint = [keys: string[], meaning: string];

interface Mission {
	title: string;
	text: string;
	keys: KeyHint[];
	/** Sets the scene and returns how far the player is; the mission ends when `done` reaches `total`. */
	start: () => () => { done: number; total: number };
}

interface TutorialGame {
	engine: VimEngine;
	state: GameState;
	enemies: EnemySystem;
	towers: TowerSystem;
	bonus: BonusSystem;
	cellWidth: number;
	cellHeight: number;
	gutterWidth: number;
	getPlayArea: () => { right: number; bottom: number };
	onFinish: () => void;
}

/** The share of the way to go in one frame, so that movement slows down as it arrives. */
function getGlide(delta: number): number {
	return 1 - Math.exp(-delta / 90);
}

/** Teaches the game by playing it: every mission is something the player also does in a real game. */
export class TutorialSystem {
	public title: string = '';
	public searchLetter: string = '';
	public markers: Array<Cell & { box: GameObjects.Rectangle }> = [];

	private step: number = 0;
	private panelWidth: number = PANEL_WIDTH;
	/** How much of the tutorial is done, from 0 to 1, as the bar shows it. */
	private barShare: number = 0;
	private isStepDone: boolean = false;
	private getProgress: () => { done: number; total: number } = () => ({ done: 0, total: 1 });

	private panel: GameObjects.Rectangle;
	private barTrack: GameObjects.Rectangle;
	private bar: GameObjects.Rectangle;
	/** Everything in the panel that changes with the step, so it can fade as one. */
	private content: GameObjects.Container;
	private titleText: GameObjects.Text;
	private bodyText: GameObjects.Text;
	private helpText: GameObjects.Text;
	private hints: Array<{ key: string; light: GameObjects.Rectangle }> = [];
	private hintParts: Array<GameObjects.Rectangle | GameObjects.Text> = [];
	private dots: GameObjects.Rectangle[] = [];
	private dotsDone: number = 0;
	/** Covers the arena while the next step is set up. */
	private veil: GameObjects.Rectangle;
	/** Glides to what the player should reach next. */
	private frame: GameObjects.Rectangle;
	private frameBox: Box | null = null;
	/** Something other than a target that the frame should point at. */
	private highlight: Box | null = null;

	constructor(private scene: Scene, private game: TutorialGame) {
		const { add } = scene;
		const { phaserBg, phaserBgPanel } = THEMES.minimal;
		const addBar = (color: number, depth: number) => add.rectangle(0, 0, 1, 1, color).setOrigin(0, 0).setScrollFactor(0).setDepth(depth);
		this.veil = addBar(phaserBg, 39);
		this.panel = addBar(phaserBgPanel, 60);
		this.barTrack = addBar(GREY, 61);
		this.bar = addBar(YELLOW, 62);
		this.frame = add.rectangle(0, 0, 1, 1).setOrigin(0, 0).setStrokeStyle(2, 0xffffff).setDepth(29).setVisible(false);

		this.titleText = add.text(PADDING, 20, '', textStyle(16, '#e6b800'));
		this.bodyText = add.text(PADDING, 52, '', { ...textStyle(16, '#ffffff'), lineSpacing: 8 });
		this.helpText = add.text(PADDING, PANEL_HEIGHT - 12, ':skip next step  :q! leave', textStyle(16, '#6b6b6b')).setOrigin(0, 1);
		this.content = add.container(0, 0).setScrollFactor(0).setDepth(63);
		this.addToContent(this.titleText, this.bodyText, this.helpText);
		this.layout();

		const onUnknownCommand = game.engine.onUnknownCommand;
		game.engine.onUnknownCommand = command => {
			if (command === ':skip') this.finishStep();
			else onUnknownCommand?.(command);
		};

		this.startStep(0);
	}

	private readonly missions: Mission[] = [
		{
			title: 'MOVE',
			text: 'Collect the 4 yellow squares. Hold a key to keep moving.',
			keys: [[['h'], 'left'], [['j'], 'down'], [['k'], 'up'], [['l'], 'right']],
			start: () => {
				this.placeCursor({ row: 8, col: 4 });
				for (const cell of [{ row: 8, col: 14 }, { row: 14, col: 14 }, { row: 14, col: 28 }, { row: 5, col: 28 }]) this.addMarker(cell);
				const total = this.markers.length;
				return () => {
					this.collectMarkers();
					return { done: total - this.markers.length, total };
				};
			}
		},
		{
			title: 'JUMP AND HIT',
			text: 'Jumping hits every enemy you pass, for free. Clear this line.',
			keys: [[['w'], 'next word'], [['b'], 'back']],
			start: () => {
				this.placeCursor({ row: 8, col: 0 });
				return this.destroyAll(this.getWords(8, [1, 2, 4]).map(cell => this.addTarget(cell, 1)));
			}
		},
		{
			title: 'MAKE A COMBO',
			text: `Kill ${COMBO_GOAL} enemies quickly in a row. From the third on, each gives extra energy.`,
			keys: [[['w'], 'next word'], [['b'], 'back']],
			start: () => {
				this.placeCursor({ row: 10, col: 0 });
				this.game.state.combo = 0;
				const words = this.getWords(10, [1, 2, 3, 4]);
				let enemies: Enemy[] = [];
				return () => {
					const { combo } = this.game.state;
					// Too slow: another try, on the same line
					if (combo < COMBO_GOAL && enemies.every(enemy => enemy.isDead)) enemies = words.map(cell => this.addTarget(cell, 1));
					return { done: Math.min(combo, COMBO_GOAL), total: COMBO_GOAL };
				};
			}
		},
		{
			title: 'DELETE TO KILL',
			text: 'These are tougher. Jump to each one and delete its word. Costs 1 energy per character.',
			keys: [[['w'], 'next word'], [['d', 'w'], 'delete']],
			start: () => {
				this.placeCursor({ row: 12, col: 0 });
				return this.destroyAll(this.getWords(12, [1, 2, 4]).map(cell => this.addTarget(cell, 9)));
			}
		},
		{
			title: 'GRAB THE GOLD',
			text: 'Sometimes a word turns to gold. Delete it before it fades to get 20 energy.',
			keys: [[['4', 'j'], 'down 4'], [['w'], 'next'], [['d', 'w'], 'delete']],
			start: () => {
				this.placeCursor({ row: 10, col: 0 });
				const [{ row, col }] = this.getWords(14, [2]);
				const text = this.game.engine.lines[row].slice(col).split(' ')[0];
				this.game.bonus.place({ row, col, text });
				return () => ({ done: this.game.bonus.word ? 0 : 1, total: 1 });
			}
		},
		{
			title: 'BUILD A TOWER',
			text: 'Towers shoot for you. Their keys and prices are on the right. Build a Sniper.',
			keys: [[['"', 's', 'p'], 'Sniper']],
			start: () => {
				this.placeCursor({ row: 12, col: 22 });
				return () => ({ done: this.countTowers(), total: 1 });
			}
		},
		{
			title: 'SURVIVE A WAVE',
			text: 'Enemies come in waves and attack your towers. Beating a wave repairs them.',
			keys: [[['w'], 'hit'], [['d', 'w'], 'delete']],
			start: () => {
				const { enemies, state } = this.game;
				const killsBefore = state.kills;
				enemies.spawnEnabled = true;
				return () => {
					this.getTower(); // builds a new one if it was destroyed
					const total = enemies.waveSize;
					const isBeaten = state.wave > 0 && enemies.isBreak;
					return { done: isBeaten ? total : Math.min(total - 1, state.kills - killsBefore), total };
				};
			}
		},
		{
			title: 'FIND AN ENEMY',
			text: 'An enemy with a letter hides far below. Search for the letter to jump there and hit it.',
			keys: [],
			start: () => {
				this.searchLetter = String.fromCharCode(97 + Math.floor(Math.random() * 26));
				this.showKeys([[['/', this.searchLetter, 'Enter'], 'search']]);
				const enemy = this.addTarget({ row: this.game.engine.cursorRow + 60, col: 20 }, 9);
				enemy.setLabel(this.searchLetter);
				return this.destroyAll([enemy]);
			}
		},
		{
			title: 'BEAT THE BOSS',
			text: 'Every fifth wave has a boss: a word that loses letters as you hurt it. Search it, then delete.',
			keys: [[['/', 'd', 'e', 'a', 'd', 'Enter'], ''], [['d', 'w'], 'delete']],
			start: () => {
				this.placeCursor({ row: 12, col: 4 });
				const { x, y } = this.getCenter(19, 22);
				const boss = this.game.enemies.addBoss(x, y, 0, 50, BOSS_WORD);
				boss.frozen = true;
				return () => ({ done: boss.isDead ? BOSS_WORD.length : BOSS_WORD.length - boss.cells.length, total: BOSS_WORD.length });
			}
		},
		{
			title: 'COPY A TOWER',
			text: 'Copies are cheaper. Select the whole tower with l and j, copy it, paste it elsewhere.',
			keys: [[['v'], 'select'], [['y'], 'copy'], [['p'], 'paste']],
			start: () => {
				const tower = this.getTower();
				const before = this.countTowers();
				this.placeCursor({ row: tower.row, col: tower.col + 1 });
				this.highlight = this.getBox(tower.row, tower.col + 1, 3, 3);
				return () => ({ done: Math.max(0, this.countTowers() - before), total: 1 });
			}
		},
		{
			title: 'CLEAR THE SCREEN',
			text: 'Surrounded! Your ultimate destroys every enemy for 20 energy.',
			keys: [[[':', 'u', 'l', 't', 'Enter'], 'destroy all']],
			start: () => {
				const { x, y } = this.getCenter(this.game.engine.cursorRow, this.game.engine.cursorCol);
				return this.destroyAll(Array.from({ length: 16 }, (_, i) => {
					const angle = (i / 16) * Math.PI * 2;
					return this.game.enemies.addEnemy(x + Math.cos(angle) * 420, y + Math.sin(angle) * 260, 20, 9);
				}));
			}
		}
	];

	/** Keeps the panel at the bottom of the play area; call again when the screen size changes. */
	layout(): void {
		const { right, bottom } = this.game.getPlayArea();
		const left = this.game.gutterWidth;
		const areaWidth = right - left;
		const panelWidth = Math.min(PANEL_WIDTH, areaWidth - PADDING);
		const x = Math.round(left + (areaWidth - panelWidth) / 2);
		const y = Math.round(bottom - PADDING / 2 - PANEL_HEIGHT);

		this.panelWidth = panelWidth;
		this.veil.setPosition(left, 0).setSize(areaWidth, bottom);
		this.panel.setPosition(x, y).setSize(panelWidth, PANEL_HEIGHT);
		this.barTrack.setPosition(x, y).setSize(panelWidth, 4);
		this.bar.setPosition(x, y).setSize(panelWidth * this.barShare, 4);
		this.content.setPosition(x, y);
		this.bodyText.setWordWrapWidth(panelWidth - PADDING * 2);
		this.placeDots();
	}

	/** Call before the engine handles the key: the Enter that ends a command must not start the game. */
	handleKeyDown(event: KeyboardEvent): void {
		for (const { key, light } of this.hints) {
			if (key !== event.key) continue;
			this.scene.tweens.killTweensOf(light);
			light.setAlpha(1);
			this.scene.tweens.add({ targets: light, alpha: 0, duration: 300 });
		}
		if (this.step === this.missions.length && event.key === 'Enter' && this.game.engine.mode === 'NORMAL') this.game.onFinish();
	}

	/** Call every frame. */
	update(delta: number): void {
		const isPlaying = !this.isStepDone && this.step < this.missions.length;
		if (isPlaying) {
			// Nobody should get stuck here for lack of energy
			if (this.game.state.energy < 20) this.game.state.energy = 100;

			const { done, total } = this.getProgress();
			this.showDots(done, total);
			if (done >= total) this.finishStep();
		}

		const stepShare = this.isStepDone ? 1 : this.dotsDone / Math.max(1, this.dots.length);
		const share = Math.min(1, (this.step + stepShare) / this.missions.length);
		this.barShare += (share - this.barShare) * getGlide(delta);
		this.bar.setSize(this.panelWidth * this.barShare, 4);
		this.moveFrame(delta, isPlaying ? this.getNextTarget() : null);
	}

	private startStep(step: number): void {
		this.step = step;
		this.isStepDone = false;
		this.highlight = null;
		this.showDots(0, 0);

		const mission = this.missions[step];
		if (mission) {
			this.setText(mission.title, `${step + 1}. `, mission.text);
			this.showKeys(mission.keys);
			this.getProgress = mission.start();
		} else {
			this.setText('READY TO PLAY', '', 'You know it all. Survive wave after wave, and beat the bosses.');
			this.showKeys([[['Enter'], 'start a real game']]);
			this.helpText.setText(':q! leave');
		}

		const { tweens } = this.scene;
		tweens.killTweensOf([this.veil, this.content]);
		tweens.add({ targets: this.veil, alpha: 0, duration: FADE_MS });
		this.content.setAlpha(0);
		tweens.add({ targets: this.content, alpha: 1, duration: FADE_MS });
	}

	private finishStep(): void {
		if (this.isStepDone || this.step === this.missions.length) return;
		this.isStepDone = true;
		playSound('cleared');
		this.titleText.setText(`${this.title} - DONE`).setColor('#ffffff');
		this.celebrate();
		this.scene.tweens.add({ targets: [this.veil, this.content], alpha: (target: unknown) => (target === this.veil ? 1 : 0), delay: NEXT_STEP_DELAY_MS - FADE_MS, duration: FADE_MS });

		this.scene.time.delayedCall(NEXT_STEP_DELAY_MS, () => {
			// Whatever a skipped step left behind
			for (const marker of this.markers) this.removeMarker(marker.box);
			this.markers = [];
			this.game.enemies.spawnEnabled = false;
			for (const enemy of this.game.enemies.activeEnemies) if (!enemy.isDead) enemy.takeDamage(enemy.hp);
			this.game.bonus.remove();
			this.startStep(this.step + 1);
		});
	}

	// ---- Panel ----

	private addToContent(...items: Array<GameObjects.Rectangle | GameObjects.Text>): void {
		for (const item of items) item.setScrollFactor(0);
		this.content.add(items);
	}

	private setText(title: string, prefix: string, text: string): void {
		this.title = title;
		this.titleText.setText(prefix + title).setColor('#e6b800');
		this.bodyText.setText(text);
	}

	/** Draws the keys as key caps, which light up when they are pressed. */
	private showKeys(hints: KeyHint[]): void {
		for (const part of this.hintParts) {
			this.scene.tweens.killTweensOf(part);
			part.destroy();
		}
		this.hintParts = [];
		this.hints = [];

		const { add } = this.scene;
		const y = PANEL_HEIGHT - 54;
		let x = PADDING;
		for (const [keys, meaning] of hints) {
			for (const key of keys) {
				const width = Math.max(KEY_SIZE, key.length * 16 + 12);
				const cap = add.rectangle(x, y, width, KEY_SIZE, GREY).setOrigin(0, 0.5);
				const light = add.rectangle(x, y, width, KEY_SIZE, YELLOW).setOrigin(0, 0.5).setAlpha(0);
				const label = add.text(x + width / 2, y, key, textStyle(16, '#ffffff')).setOrigin(0.5);
				this.hints.push({ key, light });
				this.hintParts.push(cap, light, label);
				x += width + 4;
			}
			const label = add.text(x + 4, y, meaning, textStyle(16, '#a0a0a0')).setOrigin(0, 0.5);
			this.hintParts.push(label);
			x += label.width + 20;
		}
		this.addToContent(...this.hintParts);
	}

	/** One small square for each thing to do. */
	private showDots(done: number, total: number): void {
		if (this.dots.length !== total) {
			for (const dot of this.dots) dot.destroy();
			this.dots = Array.from({ length: total }, () => this.scene.add.rectangle(0, 0, DOT_SIZE, DOT_SIZE, GREY));
			this.dotsDone = 0;
			this.addToContent(...this.dots);
			this.placeDots();
		}
		if (done === this.dotsDone) return;
		this.dots.forEach((dot, i) => {
			dot.setFillStyle(i < done ? YELLOW : GREY);
			if (i >= this.dotsDone && i < done) this.scene.tweens.add({ targets: dot, scale: { from: 2.5, to: 1 }, duration: 250 });
		});
		this.dotsDone = done;
	}

	private placeDots(): void {
		const right = this.panelWidth - PADDING - DOT_SIZE / 2;
		this.dots.forEach((dot, i) => dot.setPosition(right - (this.dots.length - 1 - i) * (DOT_SIZE + 4), 28));
	}

	/** Small squares fly up from the panel. */
	private celebrate(): void {
		for (let i = 0; i < 24; i++) {
			const x = this.panel.x + Math.random() * this.panelWidth;
			const piece = this.scene.add.rectangle(x, this.panel.y, 6, 6, i % 3 === 0 ? 0xffffff : YELLOW).setScrollFactor(0).setDepth(59);
			this.scene.tweens.add({
				targets: piece, x: x + (Math.random() - 0.5) * 80, y: this.panel.y - 40 - Math.random() * 120, alpha: 0,
				duration: 500 + Math.random() * 300, ease: 'Quad.easeOut', onComplete: () => piece.destroy()
			});
		}
	}

	// ---- The frame around the next target ----

	private getBox(row: number, col: number, width: number, height: number): Box {
		const { gutterWidth, cellWidth, cellHeight } = this.game;
		return { x: gutterWidth + col * cellWidth, y: row * cellHeight, width: width * cellWidth, height: height * cellHeight };
	}

	private getNextTarget(): Box | null {
		if (this.highlight) return this.highlight;
		const { engine, bonus, enemies } = this.game;
		const targets = [
			...this.markers.map(({ row, col }) => ({ row, col, length: 1 })),
			// Attackers move, and running after one of many would only confuse
			...enemies.activeEnemies.filter(enemy => enemy.frozen && !enemy.isDead).map(enemy => enemy.cells)
		];
		if (bonus.word) targets.push({ row: bonus.word.row, col: bonus.word.col, length: bonus.word.text.length });
		if (targets.length === 0) return null;

		const getDistance = ({ row, col }: Cell) => Math.abs(row - engine.cursorRow) + Math.abs(col - engine.cursorCol);
		const { row, col, length } = targets.reduce((best, target) => (getDistance(target) < getDistance(best) ? target : best));
		return this.getBox(row, col, length, 1);
	}

	private moveFrame(delta: number, target: Box | null): void {
		this.frame.setVisible(target !== null);
		if (!target) {
			this.frameBox = null;
			return;
		}
		const { engine } = this.game;
		const box = this.frameBox ?? this.getBox(engine.cursorRow, engine.cursorCol, 1, 1);
		const glide = getGlide(delta);
		box.x += (target.x - box.x) * glide;
		box.y += (target.y - box.y) * glide;
		box.width += (target.width - box.width) * glide;
		box.height += (target.height - box.height) * glide;
		this.frameBox = box;
		this.frame.setPosition(box.x - 4, box.y - 4).setSize(box.width + 8, box.height + 8);
	}

	// ---- Building blocks for missions ----

	private placeCursor({ row, col }: Cell): void {
		const { engine } = this.game;
		engine.setMode('NORMAL');
		engine.releaseKeys();
		engine.cursorRow = row;
		engine.cursorCol = col;
		engine.triggerCursorMoved();
	}

	private getCenter(row: number, col: number): { x: number; y: number } {
		const { gutterWidth, cellWidth, cellHeight } = this.game;
		return { x: gutterWidth + (col + 0.5) * cellWidth, y: (row + 0.5) * cellHeight };
	}

	private addMarker(cell: Cell): void {
		const { x, y } = this.getCenter(cell.row, cell.col);
		const box = this.scene.add.rectangle(x, y, this.game.cellWidth, this.game.cellHeight, YELLOW).setDepth(8);
		this.scene.tweens.add({ targets: box, alpha: 0.35, duration: 500, yoyo: true, repeat: -1 });
		this.markers.push({ ...cell, box });
	}

	private collectMarkers(): void {
		const { cursorRow, cursorCol } = this.game.engine;
		// One column of tolerance: a held key can move two columns in a slow frame
		const isReached = (marker: Cell) => marker.row === cursorRow && Math.abs(marker.col - cursorCol) <= 1;
		for (const marker of this.markers.filter(isReached)) this.removeMarker(marker.box);
		this.markers = this.markers.filter(marker => !isReached(marker));
	}

	private removeMarker(box: GameObjects.Rectangle): void {
		this.scene.tweens.killTweensOf(box);
		this.scene.tweens.add({ targets: box, alpha: 0, scale: 3, duration: 250, onComplete: () => box.destroy() });
	}

	/** An enemy that stands still. */
	private addTarget(cell: Cell, hp: number): Enemy {
		const { x, y } = this.getCenter(cell.row, cell.col);
		const enemy = this.game.enemies.addEnemy(x, y, 0, hp);
		enemy.frozen = true;
		return enemy;
	}

	private destroyAll(enemies: Enemy[]): () => { done: number; total: number } {
		return () => ({ done: enemies.filter(enemy => enemy.isDead).length, total: enemies.length });
	}

	/** The start of the nth words on a row, counted from 0. */
	private getWords(row: number, indexes: number[]): Cell[] {
		const words: Cell[] = [];
		let cell = { row, col: 0 };
		for (let i = 0; i <= Math.max(...indexes); i++) {
			words.push(cell);
			cell = VimMotions.moveForwardWord(this.game.engine.buffer, cell);
		}
		return indexes.map(i => words[i]).filter(word => word.row === row);
	}

	private countTowers(): number {
		return this.game.towers.activeTowers.filter(tower => tower.type.damage > 0).length;
	}

	/** A tower to work with, also if the player skipped building one or lost it. */
	private getTower() {
		if (this.countTowers() === 0) {
			this.game.state.energy = Math.max(100, this.game.state.energy);
			this.game.engine.onPaste?.(12, 22, 's');
		}
		return this.game.towers.activeTowers[0];
	}
}
