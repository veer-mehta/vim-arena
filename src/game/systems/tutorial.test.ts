import { Scene } from 'phaser';
import { describe, expect, test } from 'vitest';
import { GameState } from '../GameState';
import { getTip } from '../tips';
import { VimEngine } from '../vim/VimEngine';
import { BackgroundTextSystem } from './BackgroundTextSystem';
import { BonusSystem } from './BonusSystem';
import { CombatSystem } from './CombatSystem';
import { EnemySystem } from './EnemySystem';
import { TowerSystem } from './TowerSystem';
import { TutorialSystem } from './TutorialSystem';

const CELL_W = 16;
const CELL_H = 16;
const GUTTER = 80;

/** The real game rules with Phaser's drawing left out. */
function startTutorial() {
	const shape = () => new Proxy({ x: 0, y: 0, width: 0, height: 0, alpha: 1 } as Record<string, unknown>, {
		get: (target, key) => (key in target ? target[key as string] : () => shape()),
	});
	const timers: Array<() => void> = [];
	const scene = {
		add: new Proxy({}, { get: () => shape }),
		tweens: { add() {}, killTweensOf() {} },
		time: { now: 0, delayedCall: (_ms: number, fn: () => void) => { timers.push(fn); } },
		cameras: { main: { scrollX: 0, scrollY: 0, width: 1280, height: 800, zoom: 1, shake() {} } },
	} as unknown as Scene;

	const engine = new VimEngine();
	const state = new GameState();
	state.canLose = false;
	const towers = new TowerSystem(scene, engine, GUTTER, CELL_W, CELL_H, state, 30, []);
	const combat = new CombatSystem(scene, state, towers);
	const enemies = new EnemySystem(scene, state, GUTTER, CELL_W, CELL_H);
	enemies.spawnEnabled = false;
	enemies.setTowerProvider(() => towers.activeTowers);
	const background = new BackgroundTextSystem(engine);
	background.isCellProtected = (col, row) => towers.isPartOfTower(col, row);
	engine.onCursorMoved = () => background.ensureVisiblePopulated(engine.cursorRow, engine.cursorRow + 40, engine.cursorCol + 200);
	engine.onEnergyCost = amount => state.tryConsumeEnergy(amount);
	engine.onRenderAll = () => towers.scanAll();
	engine.onRenderRow = row => towers.scanRow(row);
	engine.onUltimate = () => {
		if (!state.tryUltimate()) return;
		for (const enemy of enemies.activeEnemies) if (enemy.takeDamage(100)) state.addKill('ultimate');
	};
	engine.getViewport = () => ({ startCol: 0, endCol: 73, startRow: 0, endRow: 40 });

	let finished = false;
	const bonus = new BonusSystem(scene, engine, state, GUTTER, CELL_W, CELL_H);
	const tutorial = new TutorialSystem(scene, {
		engine, state, enemies, towers, bonus, cellWidth: CELL_W, cellHeight: CELL_H, gutterWidth: GUTTER,
		getPlayArea: () => ({ right: 1200, bottom: 640 }), onFinish: () => { finished = true; },
	});

	const run = (seconds: number) => {
		for (let t = 0; t < seconds; t += 0.02) {
			engine.update(20);
			enemies.update(20, 0, 0, 1280, 800);
			towers.update(20);
			combat.update(20, enemies.activeEnemies);
			bonus.update(20);
			tutorial.update(20);
			for (const fn of timers.splice(0)) fn();
		}
	};
	const press = (...keys: string[]) => {
		for (const key of keys) {
			const event = { key } as KeyboardEvent;
			tutorial.handleKeyDown(event);
			engine.handleKeyDown(event);
			engine.handleKeyUp(event);
			run(0.04);
		}
	};
	run(0.1);
	return { engine, state, enemies, towers, tutorial, press, run, isFinished: () => finished };
}

describe('tutorial', () => {
	test('can be played from start to end with the keys it teaches', () => {
		const t = startTutorial();
		expect(t.tutorial.title).toBe('MOVE');
		for (const { row, col } of t.tutorial.markers.slice()) {
			const isMoving = () => t.tutorial.title === 'MOVE';
			while (isMoving() && t.engine.cursorRow < row) t.press('j');
			while (isMoving() && t.engine.cursorRow > row) t.press('k');
			while (isMoving() && t.engine.cursorCol < col) t.press('l');
			while (isMoving() && t.engine.cursorCol > col) t.press('h');
		}

		expect(t.tutorial.title).toBe('JUMP AND HIT');
		for (let i = 0; i < 12 && t.tutorial.title === 'JUMP AND HIT'; i++) t.press('w');

		expect(t.tutorial.title).toBe('MAKE A COMBO');
		for (let i = 0; i < 12 && t.tutorial.title === 'MAKE A COMBO'; i++) t.press('w');

		expect(t.tutorial.title).toBe('DELETE TO KILL');
		for (let i = 0; i < 12 && t.tutorial.title === 'DELETE TO KILL'; i++) t.press('w', 'd', 'w');

		expect(t.tutorial.title).toBe('GRAB THE GOLD');
		t.run(30); // it does not fade here
		t.press('4', 'j', 'w', 'w', 'd', 'w');
		t.run(1);

		expect(t.tutorial.title).toBe('BUILD A TOWER');
		t.press('"', 's', 'p');

		expect(t.tutorial.title).toBe('SURVIVE A WAVE');
		t.run(60);
		expect(t.state.wave).toBe(1);

		expect(t.tutorial.title).toBe('FIND AN ENEMY');
		t.press('/', t.tutorial.searchLetter, 'Enter');

		expect(t.tutorial.title).toBe('BEAT THE BOSS');
		t.press(...'/dead', 'Enter');
		for (let i = 0; i < 6 && t.tutorial.title === 'BEAT THE BOSS'; i++) t.press('d', 'w');

		expect(t.tutorial.title).toBe('COPY A TOWER');
		t.press('v', 'l', 'l', 'j', 'j', 'y', '1', '0', 'l', 'p');

		expect(t.tutorial.title).toBe('CLEAR THE SCREEN');
		t.press(...':ult', 'Enter');

		expect(t.tutorial.title).toBe('READY TO PLAY');
		expect(t.isFinished()).toBe(false);
		t.press('Enter');
		expect(t.isFinished()).toBe(true);
	});

	test('every step can be skipped with :skip', () => {
		const t = startTutorial();
		const titles = new Set<string>();
		for (let i = 0; i < 11; i++) {
			titles.add(t.tutorial.title);
			t.press(...':skip', 'Enter');
		}
		expect(titles.size).toBe(11);
		expect(t.tutorial.title).toBe('READY TO PLAY');
	});

	test('the Enter that ends a command does not start the game', () => {
		const t = startTutorial();
		for (let i = 0; i < 11; i++) t.press(...':skip', 'Enter');
		expect(t.tutorial.title).toBe('READY TO PLAY');
		t.press(...':x', 'Enter');
		expect(t.isFinished()).toBe(false);
	});

	test('a combo that was too slow can be tried again', () => {
		const t = startTutorial();
		t.press(...':skip', 'Enter');
		t.press(...':skip', 'Enter');
		expect(t.tutorial.title).toBe('MAKE A COMBO');
		for (let i = 0; i < 4; i++) { t.press('w'); t.state.combo = 0; }
		t.run(0.1);
		expect(t.tutorial.title).toBe('MAKE A COMBO');
		expect(t.enemies.activeEnemies.length).toBe(4);
	});

	test('skipping a wave stops it', () => {
		const t = startTutorial();
		while (t.tutorial.title !== 'SURVIVE A WAVE') t.press(...':skip', 'Enter');
		t.run(5);
		t.press(...':skip', 'Enter');
		t.run(10);
		expect(t.enemies.activeEnemies.length).toBe(1); // only the one to search for
	});

	test('energy never runs out', () => {
		const t = startTutorial();
		t.state.energy = 0;
		t.run(0.1);
		expect(t.state.energy).toBeGreaterThanOrEqual(20);
	});

	test('losing the last tower does not end it', () => {
		const t = startTutorial();
		t.state.setTowerCount(0);
		expect(t.state.isGameOver).toBe(false);
	});
});

describe('game over tips', () => {
	const after = (change: (state: GameState) => void) => {
		const state = new GameState();
		state.energy = 0;
		change(state);
		return getTip(state);
	};

	test('unused energy: suggests the ultimate if it was never used', () => {
		expect(after(s => { s.energy = 30; })).toMatch(/30 energy.*:ult/);
	});
	test('unused energy: suggests a tower after the ultimate was used', () => {
		expect(after(s => { s.energy = 50; s.tryUltimate(); })).toMatch(/30 energy.*"sp/);
	});
	test('does not suggest a tower that is too expensive by now', () => {
		expect(after(s => { s.energy = 38; s.tryUltimate(); s.elapsedSeconds = 130; })).not.toMatch(/"sp/);
	});
	test('no kills by hand: suggests attacking', () => {
		expect(after(s => s.addKill('tower'))).toMatch(/w and b/);
	});
	test('many enemies got through: suggests covering the towers', () => {
		expect(after(s => { s.addKill('player'); s.addKill('crash'); s.addKill('crash'); })).toMatch(/reached/);
	});
});

test('kills are counted by who made them', () => {
	const state = new GameState();
	state.addKill('tower');
	state.addKill('tower');
	state.addKill('player');
	expect(state.kills).toBe(3);
	expect(state.killsBy).toEqual({ tower: 2, player: 1, ultimate: 0, crash: 0 });
});

test('an unknown command is reported', () => {
	const engine = new VimEngine();
	const unknown: string[] = [];
	engine.onUnknownCommand = command => unknown.push(command);
	for (const key of [...':foo', 'Enter', ...':ult', 'Enter', '/', 'a', 'Enter']) engine.handleKeyDown({ key } as KeyboardEvent);
	expect(unknown).toEqual([':foo']);
});
