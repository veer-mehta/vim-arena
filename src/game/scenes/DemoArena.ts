import { GameObjects, Scene } from 'phaser';
import { THEMES } from '../../context/ThemeContext';
import { GameState } from '../GameState';
import { setSoundPaused } from '../sound';
import { BackgroundTextSystem } from '../systems/BackgroundTextSystem';
import { CombatSystem } from '../systems/CombatSystem';
import { EnemySystem } from '../systems/EnemySystem';
import { TowerSystem } from '../systems/TowerSystem';
import { addGridText, matchScreenResolution, measureCell, viewSize } from '../text';
import { VimEngine } from '../vim/VimEngine';

const TEXT_COLOR = '#1c2026';
const KEY_PAUSE_MS = 420;
const REBUILD_MS = 2500;
/** The waves that are shown, over and over; the last one has a boss. */
const FIRST_WAVE = 3;
const LAST_WAVE = 5;
const MOVES = ['w', 'w', 'w', 'b', 'j', 'j', 'k', 'k', 'e'];

// Right of the middle, because the menu covers the left side. Column and row are shares of the view.
const TOWERS = [
	{ register: 's', col: 0.52, row: 0.2 },
	{ register: 'p', col: 0.68, row: 0.42 },
	{ register: 'b', col: 0.84, row: 0.18 },
	{ register: 'r', col: 0.56, row: 0.7 },
	{ register: 's', col: 0.86, row: 0.68 }
];

/** The real game playing itself, for the dashboard. */
export class DemoArena extends Scene {
	private engine!: VimEngine;
	private state!: GameState;
	private towers!: TowerSystem;
	private enemies!: EnemySystem;
	private combat!: CombatSystem;
	private cell!: { width: number; height: number };
	private rows: GameObjects.Text[] = [];
	private cursor!: GameObjects.Rectangle;
	private cursorChar!: GameObjects.Text;
	private isTextDirty: boolean = true;
	private keyTimer: number = 0;

	constructor() { super('DemoArena'); }

	create() {
		const T = THEMES.minimal;
		matchScreenResolution(this);
		this.cameras.main.setBackgroundColor(T.bg);
		this.cell = measureCell(this);
		const { width: cellWidth, height: cellHeight } = this.cell;
		const { rows, cols } = this.getSize();

		this.engine = new VimEngine(rows);
		this.engine.lines = Array.from({ length: rows }, () => '');
		this.engine.getViewport = () => ({ startCol: 0, endCol: cols, startRow: 0, endRow: rows });
		this.engine.onRenderRow = row => {
			this.isTextDirty = true;
			this.towers.scanRow(row);
		};
		this.engine.onRenderAll = () => {
			this.isTextDirty = true;
			this.towers.scanAll();
		};

		this.state = new GameState();
		this.state.canLose = false;
		this.state.energy = Infinity;
		this.state.wave = FIRST_WAVE - 1;
		this.towers = new TowerSystem(this, this.engine, 0, cellWidth, cellHeight, this.state, 0, []);
		this.combat = new CombatSystem(this, this.state, this.towers);
		this.enemies = new EnemySystem(this, this.state, 0, cellWidth, cellHeight);
		this.enemies.setTowerProvider(() => this.towers.activeTowers);
		this.enemies.onWaveCleared = wave => {
			if (wave === LAST_WAVE) this.state.wave = FIRST_WAVE - 1;
		};

		for (const { register, col, row } of TOWERS) this.keepTower(register, Math.floor(row * rows), Math.floor(col * cols) - 2);
		const background = new BackgroundTextSystem(this.engine);
		background.isCellProtected = (col, row) => this.towers.isPartOfTower(col, row);
		background.ensureVisiblePopulated(0, rows - 1, cols);

		this.rows = Array.from({ length: rows }, (_, row) => addGridText(this, 0, row * cellHeight, '', TEXT_COLOR, cellHeight));
		this.cursor = this.add.rectangle(0, 0, cellWidth, cellHeight, T.phaserCursor).setOrigin(0, 0).setDepth(10);
		this.cursorChar = addGridText(this, 0, 0, '', T.bg, cellHeight).setDepth(11);
		this.engine.cursorRow = Math.floor(rows / 2);
		this.engine.cursorCol = Math.floor(cols * 0.7);
		this.isTextDirty = true;

		// The page has not been asked to make noise
		setSoundPaused(true);
		const restart = () => this.scene.restart();
		this.scale.on('resize', restart);
		const cleanUp = () => {
			this.scale.off('resize', restart);
			setSoundPaused(false);
		};
		this.events.once('shutdown', cleanUp);
		this.events.once('destroy', cleanUp);
	}

	update(_time: number, delta: number) {
		const { width, height } = viewSize(this.cameras.main);
		this.state.update(delta);
		this.enemies.update(delta, 0, 0, width, height);
		this.towers.update(delta);
		this.combat.update(delta, this.enemies.activeEnemies);

		this.keyTimer -= delta;
		if (this.keyTimer <= 0) {
			this.keyTimer = KEY_PAUSE_MS;
			this.pressNextKeys();
		}
		if (this.isTextDirty) this.renderText();

		const { cursorRow, cursorCol } = this.engine;
		this.cursor.setPosition(cursorCol * this.cell.width, cursorRow * this.cell.height);
		this.cursorChar.setPosition(this.cursor.x, this.cursor.y).setText(this.engine.lines[cursorRow]?.[cursorCol] ?? ' ');
	}

	private getSize(): { rows: number; cols: number } {
		const { width, height } = viewSize(this.cameras.main);
		return { rows: Math.max(1, Math.ceil(height / this.cell.height)), cols: Math.max(1, Math.ceil(width / this.cell.width)) };
	}

	/** Builds a tower, and builds it again whenever it is destroyed. */
	private keepTower(register: string, row: number, col: number): void {
		this.engine.onPaste?.(row, col, register);
		const tower = this.towers.activeTowers.find(t => t.row === row && t.col === col);
		if (!tower) return;
		const check = this.time.addEvent({
			delay: REBUILD_MS, loop: true, callback: () => {
				if (!tower.isDead) return;
				check.remove();
				this.keepTower(register, row, col);
			}
		});
	}

	private pressNextKeys(): void {
		const { rows, cols } = this.getSize();
		const { width, height } = viewSize(this.cameras.main);
		const visible = this.enemies.activeEnemies.filter(e => !e.isDead && e.label && e.x > width * 0.45 && e.x < width && e.y > 0 && e.y < height);
		if (visible.length > 0 && Math.random() < 0.4) {
			const { label } = visible[Math.floor(Math.random() * visible.length)];
			this.press('/', ...label!.slice(0, 3), 'Enter');
			this.cameras.main.shakeEffect.reset();
		} else {
			this.press(MOVES[Math.floor(Math.random() * MOVES.length)]);
		}

		// Stay where the menu does not cover it
		const { engine } = this;
		if (engine.cursorCol < cols * 0.45 || engine.cursorCol >= cols) engine.cursorCol = Math.floor(cols * (0.5 + Math.random() * 0.4));
		engine.cursorRow = Math.min(rows - 1, Math.max(0, engine.cursorRow));
	}

	private press(...keys: string[]): void {
		for (const key of keys) {
			const event = { key } as KeyboardEvent;
			this.engine.handleKeyDown(event);
			this.engine.handleKeyUp(event);
		}
	}

	private renderText(): void {
		this.isTextDirty = false;
		const { cols } = this.getSize();
		this.rows.forEach((text, row) => {
			const line = this.engine.lines[row] ?? '';
			text.setText([...line.slice(0, cols)].map((char, col) => (this.towers.isPartOfTower(col, row) ? ' ' : char)).join('').trimEnd());
		});
	}
}
