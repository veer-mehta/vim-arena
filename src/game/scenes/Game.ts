import { Scene, GameObjects, Tweens } from 'phaser';
import { VimEngine } from '../vim/VimEngine';
import { GameState } from '../GameState';
import { EnemySystem } from '../systems/EnemySystem';
import { TowerSystem } from '../systems/TowerSystem';
import { CombatSystem } from '../systems/CombatSystem';
import { BackgroundTextSystem } from '../systems/BackgroundTextSystem';
import { BonusSystem } from '../systems/BonusSystem';
import { PANEL_HEIGHT as TUTORIAL_HEIGHT, TutorialSystem } from '../systems/TutorialSystem';
import { addGridText, matchScreenResolution, measureCell, textStyle, viewSize } from '../text';
import { THEMES } from '../../context/ThemeContext';
import { apiFetch } from '../../api';
import { count } from '../../format';
import { getKillSquares } from '../killSquares';
import { getTip } from '../tips';
import { loadBestScore, saveBestScore } from '../bestScore';
import { playSound, toggleMute } from '../sound';

const SCROLLOFF_ROWS = 5;
const SCROLLOFF_COLS = 5;
const HUD_HEIGHT = 32;
const MODE_WIDTH = 128;
const PANEL_WIDTH = 320;
const PANEL_PADDING = 16;
// Copied text can be a whole row; the side panel shows only its start
const PICTURE_CELLS = 5;
const COMMAND_BAR_HEIGHT = 56;
// Text is drawn in blocks this many columns wide, so most sideways moves need no redraw
const RENDER_BLOCK_COLS = 40;
const BACKGROUND_TEXT_COLOR = '#23272e';
const LINE_NUMBER_COLOR = '#3d434f';
const TOO_EXPENSIVE_COLOR = '#555555';
// Firefox opens its own search on / and '
const BROWSER_KEYS = ['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', ' ', '/', "'"];
const SAVE_COMMAND = /^:(wq?)(?:\s+(.+))?$/;
// Game over: a menu on the left and the results on the right, or below it on a narrow screen
const COLUMN_WIDTH = 432;
const COLUMN_GAP = 48;
const RESULT_PADDING = 32;
const MENU_ROW_HEIGHT = 40;
const RESULT_ROW_HEIGHT = 26;
const SQUARE_SIZE = 12;
const SQUARE_STEP = 16;
const SQUARES_PER_ROW = COLUMN_WIDTH / SQUARE_STEP;
const MAX_SQUARES = SQUARES_PER_ROW * 6;
const REVEAL_MS = 900;
/** Keys the player was still pressing when the game ended must not choose anything. */
const MENU_DELAY_MS = 800;
const SQUARE_COLORS = { player: 0xe6b800, tower: 0xffffff, crash: 0xb32d2d };
// A falling bass line, faster the more enemies there are; in semitones
const MARCH = [0, -2, -4, -5];

const KEYS = [
	['hjkl', 'Move'],
	['w b', 'Hit enemies'],
	['dw', 'Delete word'],
	['i', 'Type walls'],
	['v y p', 'Copy, paste'],
	['/a', 'Find enemy'],
	[':ult', 'Destroy all'],
	[':wq', 'Save, leave'],
	[':q!', 'Leave']
];

export class Game extends Scene {
	// --- Vim layer ---
	private engine!: VimEngine;
	private cursorRect!: GameObjects.Rectangle;
	private cursorCharText!: GameObjects.Text;
	private visualRect!: GameObjects.Rectangle;
	private rowTextsBg: Map<number, GameObjects.Text> = new Map();
	private rowTextsFg: Map<number, GameObjects.Text> = new Map();
	private fontWidth: number = 16;
	private fontHeight: number = 16;
	private firstVisibleRow: number = 0;
	private firstVisibleCol: number = 0;
	private gutterBg!: GameObjects.Rectangle;
	private lineNumbers!: GameObjects.Text;
	private currentLineNumber!: GameObjects.Text;
	private clipboardBg!: GameObjects.Rectangle;
	private clipboardTitle!: GameObjects.Text;
	private clipboardEntries: GameObjects.Text[] = [];
	private enemySystem!: EnemySystem;
	private towerSystem!: TowerSystem;
	private combatSystem!: CombatSystem;
	private gameState!: GameState;
	private bonusSystem!: BonusSystem;
	private banner!: GameObjects.Text;
	private comboText!: GameObjects.Text;
	private marchTimer: number = 0;
	private marchStep: number = 0;
	private backgroundSystem!: BackgroundTextSystem;
	private tutorialSystem?: TutorialSystem;
	// --- Game Over Overlay ---
	private gameOverOverlay!: GameObjects.Rectangle;
	private gameOverContainer!: GameObjects.Container;
	private gameOverCmdLine!: GameObjects.Text;
	private gameOverCmdCursor!: GameObjects.Rectangle;
	private gameOverCmdBg!: GameObjects.Rectangle;
	private gameOverStatusText!: GameObjects.Text;
	private cursorBlinkTimer: number = 0;
	private cursorVisible: boolean = true;
	private hudBg!: GameObjects.Rectangle;
	private hudMessageText!: GameObjects.Text;
	private hudLives!: GameObjects.Text;
	private hudScore!: GameObjects.Text;
	private hudWave!: GameObjects.Text;
	private hudEnergy!: GameObjects.Text;
	private hudEnergyBg!: GameObjects.Rectangle;
	private hudModeBg!: GameObjects.Rectangle;
	private hudModeText!: GameObjects.Text;
	private gameAreaStartX: number = 0;
	private textDirty: boolean = true;
	private shownRegisters: string = '';
	/** The heading, the keys and what they do. */
	private keyList: GameObjects.Text[] = [];

	constructor() { super('Game'); }

	private gameOverCommand: string = '';
	private bestScoreText: string = '';
	private menuRows: Array<{ command: string; bar: GameObjects.Rectangle; texts: Array<{ text: GameObjects.Text; color: string }> }> = [];
	private menuIndex: number = 0;
	private gameOverAt: number = 0;
	private revealTween?: Tweens.Tween;
	private isSaving: boolean = false;

	/** Phaser reuses this object on restart, so everything a finished game left behind must be cleared. */
	init() {
		this.rowTextsBg.clear();
		this.rowTextsFg.clear();
		this.clipboardEntries = [];
		this.firstVisibleRow = 0;
		this.firstVisibleCol = 0;
		this.shownRegisters = '';
		this.gameOverCommand = '';
		this.menuIndex = 0;
		this.isSaving = false;
		this.tutorialSystem = undefined;
	}

	create() {
		const T = THEMES.minimal;

		matchScreenResolution(this);
		this.cameras.main.setBackgroundColor(T.bg);

		this.engine = new VimEngine();
		const cell = measureCell(this);
		this.fontWidth = cell.width;
		this.fontHeight = cell.height;

		this.gameAreaStartX = 80;

		// --- Side panel ---
		this.clipboardBg = this.addBar(T.phaserBgPanel, 41);
		this.clipboardTitle = this.addPanelText('TOWERS', T.phaserTextDim);
		this.keyList = [
			this.addPanelText('KEYS', T.phaserTextDim),
			this.addPanelText(KEYS.map(([key]) => key), T.phaserWarning).setLineSpacing(4),
			this.addPanelText(KEYS.map(([, meaning]) => meaning), T.phaserText).setLineSpacing(4)
		];

		// --- Cursor ---
		this.cursorRect = this.add.rectangle(0, 0, this.fontWidth, this.fontHeight, T.phaserCursor, 1.0);
		this.cursorRect.setOrigin(0, 0).setDepth(10);
		this.cursorCharText = addGridText(this, 0, 0, '', T.bg, this.fontHeight).setDepth(11);

		// --- Visual Mode Highlight ---
		this.visualRect = this.add.rectangle(0, 0, 0, 0, T.phaserVisual, 0.3);
		this.visualRect.setOrigin(0, 0).setDepth(9).setVisible(false);

		// --- Line numbers ---
		this.gutterBg = this.addBar(T.phaserBg, 49);
		this.lineNumbers = addGridText(this, this.gameAreaStartX - this.fontWidth, 0, '0', LINE_NUMBER_COLOR, this.fontHeight);
		this.lineNumbers.setOrigin(1, 0).setAlign('right').setScrollFactor(0, 1).setDepth(50);
		this.lineNumbers.setLineSpacing(this.fontHeight - this.lineNumbers.height);
		this.currentLineNumber = addGridText(this, this.lineNumbers.x, 0, '', T.phaserText, this.fontHeight);
		this.currentLineNumber.setOrigin(1, 0).setScrollFactor(0, 1).setDepth(50);

		// --- Initialize systems ---
		const isTutorial = this.registry.get('mode') === 'tutorial';
		this.gameState = new GameState();
		this.gameState.canLose = !isTutorial;
		this.enemySystem = new EnemySystem(this, this.gameState, this.gameAreaStartX, this.fontWidth, this.fontHeight);
		// Calculate game area columns to center towers
		const gameAreaCols = this.getVisibleCols();
		const centerCol = Math.floor(gameAreaCols / 2);

		this.towerSystem = new TowerSystem(this, this.engine, this.gameAreaStartX, this.fontWidth, this.fontHeight, this.gameState, centerCol, isTutorial ? [] : undefined);
		this.combatSystem = new CombatSystem(this, this.gameState, this.towerSystem);
		this.enemySystem.setTowerProvider(() => this.towerSystem.activeTowers);
		this.bonusSystem = new BonusSystem(this, this.engine, this.gameState, this.gameAreaStartX, this.fontWidth, this.fontHeight);

		this.backgroundSystem = new BackgroundTextSystem(this.engine);
		this.backgroundSystem.isCellProtected = (c, r) => this.towerSystem.isPartOfTower(c, r);

		this.towerSystem.onTowerCreated = () => {
			this.gameState.towersBuilt += 1;
			playSound('build');
		};
		this.towerSystem.onTowerDestroyed = () => { this.gameState.towersLost += 1; };
		this.towerSystem.onTowerDeletedByEdit = () => { this.gameState.towersLost += 1; };
		this.towerSystem.onPasteFailed = () => {
			this.flashEnergyHUD();
		};

		// --- Vim engine events ---
		this.engine.getViewport = () => {
			return {
				startCol: this.firstVisibleCol,
				endCol: this.firstVisibleCol + this.getVisibleCols(),
				startRow: this.firstVisibleRow,
				endRow: this.firstVisibleRow + this.getVisibleRows()
			};
		};
		this.engine.onCursorMoved = () => this.updateCursorPosition();
		this.engine.onRenderAll = () => {
			this.textDirty = true;
			this.towerSystem.scanAll();
		};
		this.engine.onRenderRow = (row: number) => {
			this.textDirty = true;
			this.towerSystem.scanRow(row);
		};

		this.engine.onEnergyCost = (amount: number) => {
			if (this.gameState.tryConsumeEnergy(amount)) return true;
			this.flashEnergyHUD();
			return false;
		};

		// --- Waves and rewards ---
		this.banner = this.add.text(0, 0, '', {
			...textStyle(24, T.phaserText), align: 'center', lineSpacing: 12, backgroundColor: T.bg, padding: { x: 24, y: 16 }
		}).setOrigin(0.5, 1).setDepth(40).setScrollFactor(0).setAlpha(0);
		this.comboText = addGridText(this, 0, 0, '', T.phaserWarning, this.fontHeight).setDepth(31);
		this.enemySystem.onWaveStart = (wave, boss) => {
			this.showBanner(boss ? `Wave ${wave}\n${boss}` : `Wave ${wave}`, boss ? '#e04a3f' : T.phaserText);
			playSound(boss ? 'boss' : 'wave');
		};
		this.enemySystem.onWaveCleared = (wave, energy) => {
			this.showBanner(`Wave ${wave} cleared\nTowers repaired\n+${energy} energy`, T.phaserWarning);
			playSound('cleared');
		};
		this.gameState.onKill = source => {
			if (source !== 'player') {
				playSound('kill');
				return;
			}
			const { combo } = this.gameState;
			// Higher with every kill, for up to two octaves
			playSound('strike', Math.min(24, combo * 2));
			if (combo >= 3) this.showCombo(combo);
		};

		// --- Game state events ---
		this.gameState.onGameOver = () => {
			playSound('gameOver');
			this.updateBestScore();
			this.showGameOver(true);
		};

		this.engine.onQuit = () => this.quitToDashboard();
		this.engine.onSaveQuit = name => this.endGameAndSave(name);
		this.engine.onLeaderboard = () => {
			if ((window as any).__vimArenaLeaderboard) {
				(window as any).__vimArenaLeaderboard();
			} else {
				window.location.pathname = '/leaderboard';
			}
		};

		this.engine.onUltimate = () => {
			if (this.gameState.tryUltimate()) {
				playSound('ultimate');
				const { width, height } = viewSize(this.cameras.main);
				const rect = this.add.rectangle(0, 0, width, height, 0xffffff, 0.4);
				rect.setOrigin(0, 0).setDepth(400).setScrollFactor(0);
				this.tweens.add({
					targets: rect,
					alpha: 0,
					duration: 500,
					onComplete: () => rect.destroy()
				});

				for (const enemy of this.enemySystem.activeEnemies) {
					if (!enemy.isDead && enemy.takeDamage(100)) this.gameState.addKill('ultimate');
				}
			}
		};

		// --- HUD and Overlays ---
		const addHudText = (originX: number, color: string) =>
			this.add.text(0, 0, '', textStyle(16, color)).setOrigin(originX, 0.5).setDepth(101).setScrollFactor(0);

		this.hudBg = this.addBar(T.phaserBgPanel, 100);
		this.hudModeBg = this.addBar(T.phaserAccentNum, 100);
		this.hudModeText = addHudText(0.5, T.bg);
		this.hudMessageText = addHudText(0, T.phaserText);
		this.hudScore = addHudText(1, T.phaserText);
		this.hudLives = addHudText(1, T.phaserText);
		this.hudEnergyBg = this.addBar(T.phaserSuccessNum, 100).setVisible(false);
		this.hudEnergy = addHudText(1, T.phaserSuccess);
		this.hudWave = addHudText(1, T.phaserTextDim);

		const showMessage = (message: string) => { this.hudMessageText.setText(message); };
		const MODE_COLORS = { NORMAL: T.phaserAccentNum, INSERT: T.phaserSuccessNum, VISUAL: 0xb48ead, COMMAND: T.phaserWarningNum };
		this.engine.onUnknownCommand = command => {
			if (command === ':mute') showMessage(toggleMute() ? 'Sound off' : 'Sound on');
			else showMessage(`No command ${command}`);
		};
		this.engine.onStatusUpdate = status => {
			this.hudModeBg.setFillStyle(MODE_COLORS[this.engine.mode]);
			this.hudModeText.setText(this.engine.mode);
			showMessage(status);
		};

		// Game over overlay (created but populated in showGameOver)
		this.gameOverOverlay = this.addBar(T.phaserBg, 300).setAlpha(0.85).setVisible(false);

		// Container holds all game-over UI so it can be hidden/shown cleanly
		this.gameOverContainer = this.add.container(0, 0).setDepth(301).setScrollFactor(0).setVisible(false);

		// Command line at the bottom — a vim-style bar
		const addCommandText = (originX: number, color: string) =>
			this.add.text(0, 0, '', textStyle(16, color)).setOrigin(originX, 0.5).setDepth(312).setScrollFactor(0).setVisible(false);
		this.gameOverCmdBg = this.addBar(T.phaserBgPanel, 310).setVisible(false);
		this.gameOverCmdLine = addCommandText(0, T.phaserText);
		this.gameOverCmdCursor = this.add.rectangle(0, 0, 16, 16, T.phaserCursor)
			.setOrigin(0, 0.5).setDepth(313).setScrollFactor(0).setVisible(false);
		this.gameOverStatusText = addCommandText(1, T.phaserTextDim);

		showMessage(':mute sound on/off');

		const releaseKeys = () => this.engine.releaseKeys();
		this.scale.on('resize', this.handleResize, this);
		this.game.events.on('blur', releaseKeys);
		this.events.once('shutdown', () => {
			this.scale.off('resize', this.handleResize, this);
			this.game.events.off('blur', releaseKeys);
		});

		// Last, because the tutorial wraps the engine callbacks set above
		if (isTutorial) {
			this.enemySystem.spawnEnabled = false;
			this.bonusSystem.spawnEnabled = false;
			this.tutorialSystem = new TutorialSystem(this, {
				engine: this.engine, state: this.gameState, enemies: this.enemySystem, towers: this.towerSystem, bonus: this.bonusSystem,
				cellWidth: this.fontWidth, cellHeight: this.fontHeight, gutterWidth: this.gameAreaStartX,
				getPlayArea: () => this.getPlayArea(), onFinish: () => this.startRealGame()
			});
		}

		// After the tutorial, whose panel moves the banner up
		this.layout();

		// --- Input ---
		// Not through Phaser: it repeats earlier keys when several arrive within one frame
		const listeners = new AbortController();
		this.events.once('shutdown', () => listeners.abort());
		this.events.once('destroy', () => listeners.abort());
		window.addEventListener('keydown', event => {
			if (this.isSaving) return;
			if (this.gameState.isGameOver) {
				this.handleGameOverKey(event);
				return;
			}

			// Keep the browser from acting on keys the game uses
			if (BROWSER_KEYS.includes(event.key)) {
				event.preventDefault();
			}
			this.tutorialSystem?.handleKeyDown(event);
			this.engine.handleKeyDown(event);
		}, { signal: listeners.signal });

		window.addEventListener('keyup', event => this.engine.handleKeyUp(event), { signal: listeners.signal });

		// Initialize display
		this.engine.triggerCursorMoved();
	}

	private handleGameOverKey(event: KeyboardEvent): void {
		const { key } = event;
		const isMenuKey = this.gameOverCommand === '';
		if (isMenuKey && key !== ':') {
			const step = { j: 1, ArrowDown: 1, k: -1, ArrowUp: -1 }[key];
			if (this.time.now - this.gameOverAt < MENU_DELAY_MS) return;
			if (step) this.selectMenuRow((this.menuIndex + step + this.menuRows.length) % this.menuRows.length);
			else if (key === 'Enter') this.chooseMenuRow();
			return;
		}

		if (key === 'Enter') {
			this.runGameOverCommand();
			return;
		}
		if (key === 'Escape') this.gameOverCommand = '';
		else if (key === 'Backspace') this.gameOverCommand = this.gameOverCommand.slice(0, -1);
		else if (key.length === 1) this.gameOverCommand += key;
		this.updateGameOverCmdLine();
	}

	private runGameOverCommand(): void {
		const save = SAVE_COMMAND.exec(this.gameOverCommand.trimEnd());
		if (save) {
			this.saveScore(save[1] === 'wq', save[2]);
		} else if (this.gameOverCommand === ':q' || this.gameOverCommand === ':q!') {
			this.quitToDashboard();
		} else if (this.gameOverCommand === ':e!') {
			this.scene.restart();
		} else {
			// Unknown command — flash red
			this.gameOverCmdLine.setColor(THEMES.minimal.phaserDanger);
			this.time.delayedCall(400, () => this.gameOverCmdLine.setColor(THEMES.minimal.phaserText));
		}
	}

	private selectMenuRow(index: number): void {
		this.menuIndex = index;
		this.menuRows.forEach(({ bar, texts }, i) => {
			bar.setFillStyle(i === index ? THEMES.minimal.phaserCursor : THEMES.minimal.phaserBg);
			for (const { text, color } of texts) text.setColor(i === index ? THEMES.minimal.bg : color);
		});
	}

	/** A guest still has to type a name, so saving only starts the command. */
	private chooseMenuRow(): void {
		const { command } = this.menuRows[this.menuIndex];
		const needsName = command.endsWith(' name');
		this.gameOverCommand = needsName ? command.slice(0, -'name'.length) : command;
		this.updateGameOverCmdLine();
		if (!needsName) this.runGameOverCommand();
	}

	private updateGameOverCmdLine() {
		const T = THEMES.minimal;
		const cmd = this.gameOverCommand;
		this.gameOverCmdLine.setText(cmd || '');

		const save = SAVE_COMMAND.exec(cmd.trimEnd());
		let hint = cmd ? 'Type a command + Enter' : 'j/k and Enter';
		if (cmd === ':w ' || cmd === ':wq ') hint = 'Type a name + Enter';
		else if (save) {
			const name = save[2] ? ` as ${this.getSaveName(save[2])}` : '';
			hint = `Enter: save${name}, ${save[1] === 'wq' ? 'leave' : 'play again'}`;
		}
		else if (cmd === ':e!') hint = 'Enter: play again, no save';
		else if (cmd === ':q' || cmd === ':q!') hint = 'Enter: leave, no save';
		this.gameOverCmdLine.setColor(hint.startsWith('Enter') ? T.phaserWarning : T.phaserText);
		this.gameOverStatusText.setText(hint);

		this.gameOverCmdCursor.x = this.gameOverCmdLine.x + this.gameOverCmdLine.width;
	}

	update(_time: number, delta: number) {
		if (!this.gameState.isGameOver) this.engine.update(delta);
		// Drawn here, so several changes in one frame cost one redraw
		if (this.textDirty) {
			this.textDirty = false;
			this.renderText();
		}

		if (this.gameState.isGameOver) {
			// Blink cursor
			this.cursorBlinkTimer += delta;
			if (this.cursorBlinkTimer > 530) {
				this.cursorBlinkTimer = 0;
				this.cursorVisible = !this.cursorVisible;
				this.gameOverCmdCursor.setVisible(this.cursorVisible && !this.isSaving);
			}
			return;
		}

		const cam = this.cameras.main;
		const scrollX = cam.scrollX;
		const scrollY = cam.scrollY;
		const { width: vpW, height: vpH } = viewSize(cam);

		this.gameState.update(delta);
		this.enemySystem.update(delta, scrollX, scrollY, vpW, vpH);
		this.towerSystem.update(delta);
		this.combatSystem.update(delta, this.enemySystem.activeEnemies);

		this.bonusSystem.update(delta);
		this.playMarch(delta);

		this.updateRegistersUI();
		this.tutorialSystem?.update(delta);
		this.updateHUD();
		this.updateGutterLineNumbers();
	}

	private getVisibleCols(): number {
		const width = viewSize(this.cameras.main).width - this.gameAreaStartX - PANEL_WIDTH;
		return Math.max(1, Math.floor(width / this.fontWidth));
	}

	private getVisibleRows(): number {
		return Math.max(1, Math.floor((viewSize(this.cameras.main).height - HUD_HEIGHT) / this.fontHeight));
	}

	/** The arena ends on a whole cell; the side panel and the status bar take what is left, so no letter is cut. */
	private getPlayArea(): { right: number; bottom: number } {
		return {
			right: this.gameAreaStartX + this.getVisibleCols() * this.fontWidth,
			bottom: this.getVisibleRows() * this.fontHeight
		};
	}

	/** A plain rectangle that stays in place; `layout` gives it its position and size. */
	private addBar(color: number, depth: number): GameObjects.Rectangle {
		return this.add.rectangle(0, 0, 1, 1, color).setOrigin(0, 0).setDepth(depth).setScrollFactor(0);
	}

	/** Places everything that depends on the screen size. */
	private layout(): void {
		const { width, height } = viewSize(this.cameras.main);
		const { right, bottom } = this.getPlayArea();

		this.gutterBg.setSize(this.gameAreaStartX, height);
		this.clipboardBg.setPosition(right, 0).setSize(width - right, height);
		this.clipboardTitle.setPosition(right + PANEL_PADDING, 20);

		const barHeight = height - bottom;
		const textY = bottom + barHeight / 2;
		this.banner.setPosition((this.gameAreaStartX + right) / 2, bottom - 24 - (this.tutorialSystem ? TUTORIAL_HEIGHT : 0));
		this.hudBg.setPosition(0, bottom).setSize(width, barHeight);
		this.hudModeBg.setPosition(0, bottom).setSize(MODE_WIDTH, barHeight);
		this.hudModeText.setPosition(MODE_WIDTH / 2, textY);
		this.hudMessageText.setPosition(MODE_WIDTH + 16, textY);
		this.hudScore.setPosition(width - 16, textY);
		this.hudLives.setPosition(width - 184, textY);
		this.hudEnergyBg.setPosition(width - 520, bottom).setSize(176, barHeight);
		this.hudEnergy.setPosition(width - 352, textY);
		this.hudWave.setPosition(width - 536, textY);

		const commandY = height - COMMAND_BAR_HEIGHT / 2;
		this.gameOverOverlay.setSize(width, height);
		this.gameOverCmdBg.setPosition(0, height - COMMAND_BAR_HEIGHT).setSize(width, COMMAND_BAR_HEIGHT);
		this.gameOverCmdLine.setPosition(16, commandY);
		this.gameOverCmdCursor.setY(commandY);
		this.gameOverStatusText.setPosition(width - 16, commandY);
	}

	// ---- Waves and rewards ----
	private showBanner(text: string, color: string): void {
		this.tweens.killTweensOf(this.banner);
		this.banner.setText(text).setColor(color).setAlpha(1);
		this.tweens.add({ targets: this.banner, alpha: 0, delay: 1400, duration: 500 });
	}

	private showCombo(combo: number): void {
		const { cursorRow, cursorCol } = this.engine;
		this.tweens.killTweensOf(this.comboText);
		this.comboText.setText(`x${combo}`).setAlpha(1).setPosition(
			this.gameAreaStartX + (cursorCol + 1) * this.fontWidth,
			(cursorRow > this.firstVisibleRow ? cursorRow - 1 : cursorRow + 1) * this.fontHeight
		);
		this.tweens.add({ targets: this.comboText, alpha: 0, delay: 500, duration: 400 });
	}

	private playMarch(delta: number): void {
		const count = this.enemySystem.activeEnemies.length;
		this.marchTimer -= delta;
		if (count === 0 || this.marchTimer > 0) return;
		playSound('march', MARCH[this.marchStep]);
		this.marchStep = (this.marchStep + 1) % MARCH.length;
		this.marchTimer = Math.max(200, 720 - count * 25);
	}

	// ---- Text rendering ----
	private renderText(): void {
		const T = THEMES.minimal;

		const visibleRows = Math.ceil(viewSize(this.cameras.main).height / this.fontHeight) + 2;
		const startRow = this.firstVisibleRow;
		const endRow = startRow + visibleRows;

		// Clean up rows outside the current viewport
		for (const rows of [this.rowTextsBg, this.rowTextsFg]) {
			for (const [row, text] of rows) {
				if (row < startRow || row >= endRow) {
					text.destroy();
					rows.delete(row);
				}
			}
		}
		const startCol = Math.floor(this.firstVisibleCol / RENDER_BLOCK_COLS) * RENDER_BLOCK_COLS;
		const endCol = startCol + this.getVisibleCols() + RENDER_BLOCK_COLS;

		for (let r = startRow; r < endRow && r < this.engine.lines.length; r++) {
			const line = this.engine.lines[r] ?? '';
			let bgString = '';
			let fgString = '';

			const maxC = Math.min(line.length, endCol);
			for (let c = startCol; c < maxC; c++) {
				if (line[c] === ' ') {
					bgString += ' ';
					fgString += ' ';
				} else if (this.towerSystem?.isPartOfTower(c, r)) {
					bgString += ' ';
					fgString += ' ';
				} else if (this.engine.isBackground(r, c)) {
					bgString += line[c];
					fgString += ' ';
				} else {
					bgString += ' ';
					fgString += line[c];
				}
			}

			const x = this.gameAreaStartX + startCol * this.fontWidth;
			this.drawRow(this.rowTextsBg, r, x, bgString, BACKGROUND_TEXT_COLOR);
			this.drawRow(this.rowTextsFg, r, x, fgString, T.phaserText);
		}

		const cursorLine = this.engine.lines[this.engine.cursorRow] || '';
		this.cursorCharText.setText(cursorLine[this.engine.cursorCol] || ' ');
	}

	private drawRow(rows: Map<number, GameObjects.Text>, row: number, x: number, line: string, color: string): void {
		const text = line.trimEnd();
		const existing = rows.get(row);
		if (existing) existing.setText(text).setX(x);
		// Most rows hold no player text, so nothing is created for them
		else if (text) rows.set(row, addGridText(this, x, row * this.fontHeight, text, color, this.fontHeight));
	}

	// --- Cursor + camera scroll ----
	private updateCursorPosition() {
		this.cursorRect.x = Math.floor(this.gameAreaStartX + this.engine.cursorCol * this.fontWidth);
		this.cursorRect.y = Math.floor(this.engine.cursorRow * this.fontHeight);

		this.cursorCharText.x = this.cursorRect.x;
		this.cursorCharText.y = this.cursorRect.y;

		if (this.engine.mode === 'VISUAL' && this.engine.visualStart) {
			const startR = Math.min(this.engine.visualStart.row, this.engine.cursorRow);
			const endR = Math.max(this.engine.visualStart.row, this.engine.cursorRow);
			const startC = Math.min(this.engine.visualStart.col, this.engine.cursorCol);
			const endC = Math.max(this.engine.visualStart.col, this.engine.cursorCol);

			this.visualRect.x = this.gameAreaStartX + startC * this.fontWidth;
			this.visualRect.y = startR * this.fontHeight;
			this.visualRect.width = (endC - startC + 1) * this.fontWidth;
			this.visualRect.height = (endR - startR + 1) * this.fontHeight;
			this.visualRect.setVisible(true);
		} else {
			this.visualRect.setVisible(false);
		}

		const cam = this.cameras.main;
		const visibleRows = this.getVisibleRows();
		const visibleCols = this.getVisibleCols();

		if (this.engine.cursorRow < this.firstVisibleRow + SCROLLOFF_ROWS)
			this.firstVisibleRow = Math.max(0, this.engine.cursorRow - SCROLLOFF_ROWS);
		if (this.engine.cursorRow > this.firstVisibleRow + visibleRows - SCROLLOFF_ROWS - 1)
			this.firstVisibleRow = Math.max(0, this.engine.cursorRow - visibleRows + SCROLLOFF_ROWS + 1);

		if (this.engine.cursorCol < this.firstVisibleCol + SCROLLOFF_COLS)
			this.firstVisibleCol = Math.max(0, this.engine.cursorCol - SCROLLOFF_COLS);
		if (this.engine.cursorCol > this.firstVisibleCol + visibleCols - SCROLLOFF_COLS - 1)
			this.firstVisibleCol = Math.max(0, this.engine.cursorCol - visibleCols + SCROLLOFF_COLS + 1);

		cam.setScroll(this.firstVisibleCol * this.fontWidth, this.firstVisibleRow * this.fontHeight);

		// Ensure background text exists anywhere the camera goes
		this.backgroundSystem.ensureVisiblePopulated(
			this.firstVisibleRow,
			this.firstVisibleRow + visibleRows + 10,
			this.firstVisibleCol + visibleCols + 200
		);

		this.textDirty = true;
	}

	// ---- Gutter line numbers ----
	private updateGutterLineNumbers() {
		const { cursorRow } = this.engine;
		const count = Math.ceil(viewSize(this.cameras.main).height / this.fontHeight) + 2;
		const numbers = Array.from({ length: count }, (_, i) => {
			const row = this.firstVisibleRow + i;
			return row === cursorRow ? '' : Math.abs(row - cursorRow);
		});
		// One text for all rows, because each text that changes is sent to the graphics card separately
		this.lineNumbers.setText(numbers.join('\n')).setY(this.firstVisibleRow * this.fontHeight);
		this.currentLineNumber.setText(String(cursorRow + 1)).setY(cursorRow * this.fontHeight);
	}

	private handleResize(): void {
		this.layout();
		this.shownRegisters = '';
		this.updateRegistersUI();
		this.tutorialSystem?.layout();
		this.updateCursorPosition();
		if (this.gameState.isGameOver) this.showGameOver();
	}

	private updateHUD(): void {
		const { towerCount, wave } = this.gameState;
		this.hudLives.setText(`Towers ${towerCount}`).setColor(towerCount === 1 && !this.tutorialSystem ? '#e04a3f' : THEMES.minimal.phaserText);
		this.hudScore.setText(`Kills ${this.gameState.kills}`);
		this.hudWave.setText(wave > 0 ? `Wave ${wave}` : '');
		// On a small screen a long message needs this place
		this.hudWave.setVisible(this.hudMessageText.x + this.hudMessageText.width < this.hudWave.x - this.hudWave.width);
		this.hudEnergy.setText(`Energy ${this.gameState.energy}`);
	}

	private flashEnergyHUD(): void {
		const T = THEMES.minimal;

		playSound('denied');
		// Invert colors
		this.hudEnergy.setColor(T.bg);
		this.hudEnergyBg.setVisible(true);

		// Flip back after short delay
		this.time.delayedCall(250, () => {
			this.hudEnergy.setColor(T.phaserSuccess);
			this.hudEnergyBg.setVisible(false);
		});
	}

	private formatTime(seconds: number): string {
		const mins = Math.floor(seconds / 60);
		const secs = Math.floor(seconds % 60);
		return `${mins.toString().padStart(2, '0')}:${secs.toString().padStart(2, '0')}`;
	}

	// ---- Game over ----
	private showGameOver(isNew: boolean = false): void {
		const T = THEMES.minimal;
		const state = this.gameState;
		const { width, height } = viewSize(this.cameras.main);
		// A low window shows two columns even if they must shrink a little: one tall column would shrink more
		const isWide = width >= 2 * COLUMN_WIDTH + 3 * RESULT_PADDING + COLUMN_GAP || width > height * 1.3;

		if (isNew) this.gameOverAt = this.time.now;
		this.revealTween?.stop();
		this.banner.setVisible(false);
		this.comboText.setVisible(false);
		this.gameOverOverlay.setVisible(true);
		const panel = this.gameOverContainer.setVisible(true);
		panel.removeAll(true);

		const addText = (x: number, y: number, text: string, color: string, size = 16, originX = 0) => {
			const item = this.add.text(x, y, text, textStyle(size, color)).setOrigin(originX, 0);
			panel.add(item);
			return item;
		};
		const addRect = (x: number, y: number, w: number, h: number, color: number) => {
			const item = this.add.rectangle(x, y, w, h, color).setOrigin(0, 0);
			panel.add(item);
			return item;
		};

		const background = addRect(0, 0, 1, 1, T.phaserBg);
		const left = RESULT_PADDING;
		addText(left, 32, 'Game over', T.phaserDanger, 24);
		const killsText = addText(left, 72, '', T.phaserWarning, 40);
		addText(left, 128, this.bestScoreText, T.phaserTextDim);

		const isGuest = !(window as any).googlePlayerName;
		let y = 176;
		this.menuRows = [
			[isGuest ? ':w name' : ':w', 'Save, play again'], [isGuest ? ':wq name' : ':wq', 'Save, leave'],
			[':e!', 'Play again'], [':q!', 'Leave']
		].map(([command, meaning], i) => {
			const bar = addRect(0, y, COLUMN_WIDTH + 2 * RESULT_PADDING, MENU_ROW_HEIGHT, T.phaserBg).setInteractive({ useHandCursor: true });
			bar.on('pointerover', () => this.selectMenuRow(i));
			bar.on('pointerdown', () => {
				if (this.isSaving) return;
				this.selectMenuRow(i);
				this.chooseMenuRow();
			});
			const texts = [
				{ text: addText(left, y + 12, command, T.phaserText), color: T.phaserText },
				{ text: addText(left + 152, y + 12, meaning, T.phaserTextDim), color: T.phaserTextDim }
			];
			y += MENU_ROW_HEIGHT;
			return { command, bar, texts };
		});
		this.selectMenuRow(this.menuIndex);
		const menuBottom = y;

		// --- Results ---
		const x = isWide ? COLUMN_WIDTH + 2 * RESULT_PADDING + COLUMN_GAP : left;
		y = isWide ? 36 : menuBottom + 24;
		const { squares, killsPerSquare } = getKillSquares(state.killsBy, MAX_SQUARES);
		const picture = this.add.graphics({ x, y });
		panel.add(picture);
		const reveal = (share: number) => {
			killsText.setText(count(Math.round(state.kills * share), 'kill'));
			picture.clear();
			squares.slice(0, Math.round(squares.length * share)).forEach((kind, i) => {
				picture.fillStyle(SQUARE_COLORS[kind]);
				picture.fillRect(i % SQUARES_PER_ROW * SQUARE_STEP, Math.floor(i / SQUARES_PER_ROW) * SQUARE_STEP, SQUARE_SIZE, SQUARE_SIZE);
			});
		};
		if (squares.length > 0) y += Math.ceil(squares.length / SQUARES_PER_ROW) * SQUARE_STEP + 20;

		const addResult = (label: string, value: string | number, color?: number) => {
			if (color !== undefined) addRect(x, y + 2, SQUARE_SIZE, SQUARE_SIZE, color);
			addText(color === undefined ? x : x + 24, y, label, T.phaserTextDim);
			addText(x + COLUMN_WIDTH, y, String(value), T.phaserText, 16, 1);
			y += RESULT_ROW_HEIGHT;
		};
		addResult('By you', state.killsBy.player + state.killsBy.ultimate, SQUARE_COLORS.player);
		addResult('By towers', state.killsBy.tower, SQUARE_COLORS.tower);
		addResult('Hit a tower', state.killsBy.crash, SQUARE_COLORS.crash);
		if (killsPerSquare > 1) addResult('Kills per square', killsPerSquare);
		y += 16;
		addResult('Wave', state.wave);
		addResult('Time', this.formatTime(state.elapsedSeconds));
		addResult('Best combo', `x${state.bestCombo}`);
		addResult('Gold words', state.goldWords);
		y += 16;
		y += addText(x, y, getTip(state), T.phaserText).setWordWrapWidth(COLUMN_WIDTH).setLineSpacing(8).height;

		const panelWidth = x + COLUMN_WIDTH + RESULT_PADDING;
		const panelHeight = Math.max(menuBottom, y) + RESULT_PADDING;
		const freeHeight = height - COMMAND_BAR_HEIGHT;
		const scale = Math.min(1, width / panelWidth, freeHeight / panelHeight);
		panel.setScale(scale).setPosition(Math.round((width - panelWidth * scale) / 2), Math.round((freeHeight - panelHeight * scale) / 2));
		// As wide as the screen, so nothing behind it is cut in the middle of a word
		background.setPosition(-panel.x / scale, 0).setSize(width / scale, panelHeight);
		for (const item of panel.list) (item as GameObjects.Text).setScrollFactor(0);

		reveal(isNew ? 0 : 1);
		if (isNew) {
			this.revealTween = this.tweens.addCounter({
				from: 0, to: 1, duration: REVEAL_MS, ease: 'Sine.easeOut', onUpdate: tween => reveal(tween.getValue() ?? 1)
			});
		}

		for (const item of [this.gameOverCmdBg, this.gameOverCmdLine, this.gameOverCmdCursor, this.gameOverStatusText]) {
			item.setVisible(true);
		}
		this.updateGameOverCmdLine();
	}

	private updateBestScore(): void {
		const { kills } = this.gameState;
		const best = loadBestScore();
		if (kills > best) saveBestScore(kills);
		this.bestScoreText = kills > best ? 'New best on this device' : `Best on this device: ${best}`;
	}

	/** `:wq` during play: stop the game first, so the score is final and a failed save can be retried. */
	private endGameAndSave(name?: string): void {
		if (this.tutorialSystem) {
			this.quitToDashboard();
			return;
		}
		this.gameState.isGameOver = true;
		this.gameOverCommand = name ? `:wq ${name}` : ':wq';
		this.updateBestScore();
		this.showGameOver(true);
		this.saveScore(true, name);
	}

	private getSaveName(customName?: string): string {
		const name: string = customName || (window as any).googlePlayerName || 'GUEST';
		return name.substring(0, 10).toUpperCase();
	}

	private async saveScore(quitAfter: boolean, customName?: string): Promise<void> {
		this.isSaving = true;
		this.gameOverCmdLine.setText('Saving...').setColor(THEMES.minimal.phaserWarning);
		this.gameOverCmdCursor.setVisible(false);

		try {
			await apiFetch('/scores', {
				method: 'POST',
				headers: { 'Content-Type': 'application/json' },
				body: JSON.stringify({ playerName: this.getSaveName(customName), score: this.gameState.kills })
			});
		} catch (e) {
			console.error('Failed to save score', e);
			this.isSaving = false;
			this.updateGameOverCmdLine();
			this.gameOverStatusText.setText('Not saved. Enter: retry, Esc: cancel');
			return;
		}

		if (quitAfter) this.quitToDashboard();
		else this.scene.restart();
	}

	private startRealGame() {
		if ((window as any).__vimArenaPlay) (window as any).__vimArenaPlay();
		else window.location.pathname = '/play';
	}

	private quitToDashboard() {
		if ((window as any).__vimArenaQuit) {
			(window as any).__vimArenaQuit();
		} else {
			window.location.pathname = '/dashboard';
		}
	}


	// ---- Side panel ----
	private addPanelText(text: string | string[], color: string, x = 0, y = 0): GameObjects.Text {
		return this.add.text(x, y, text, textStyle(16, color)).setScrollFactor(0).setDepth(42);
	}

	private updateRegistersUI(): void {
		const T = THEMES.minimal;
		const clipboard = this.towerSystem.clipboard;
		const unnamed = clipboard.getUnnamed();
		const entries = Array.from(clipboard.getRegisters(), ([register, entry]) => ({ keys: `"${register}p`, entry }))
			.sort((a, b) => (a.keys < b.keys ? -1 : 1));
		if (unnamed) entries.unshift({ keys: 'p', entry: unnamed });

		const rows = entries.map(({ keys, entry }) => {
			const cost = clipboard.getEntryCost(entry);
			return {
				name: entry.towerType.name.replace(' Tower', ''),
				keys: `${keys} ${cost}E`,
				picture: entry.towerType.pattern.slice(0, PICTURE_CELLS).map(line => line.slice(0, PICTURE_CELLS)),
				canPay: this.gameState.energy >= cost
			};
		});
		// Creating text is slow, so this is redrawn only when a register, a price or what the player can pay has changed
		const current = JSON.stringify(rows);
		if (current === this.shownRegisters) return;
		this.shownRegisters = current;

		for (const entry of this.clipboardEntries) entry.destroy();
		this.clipboardEntries = [];

		const x = this.getPlayArea().right + PANEL_PADDING;
		const textX = x + PICTURE_CELLS * 16 + 24;
		let y = 48;
		for (const { name, keys, picture, canPay } of rows) {
			const image = this.addPanelText(picture, canPay ? T.phaserText : TOO_EXPENSIVE_COLOR, x, y);
			const height = Math.max(image.height, 40);
			const textY = y + (height - 40) / 2;
			image.y += (height - image.height) / 2;
			this.clipboardEntries.push(
				image,
				this.addPanelText(name, canPay ? T.phaserText : TOO_EXPENSIVE_COLOR, textX, textY),
				this.addPanelText(keys, canPay ? T.phaserWarning : TOO_EXPENSIVE_COLOR, textX, textY + 24)
			);
			y += height + 12;
		}

		// The list stays below the registers, however many there are
		const [title, keys, meanings] = this.keyList;
		title.setPosition(x, y + 8);
		keys.setPosition(x, y + 36);
		meanings.setPosition(x + 96, y + 36);
	}
}
