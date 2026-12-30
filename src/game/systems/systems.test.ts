import { Scene } from 'phaser';
import { describe, expect, test } from 'vitest';
import { GameState } from '../GameState';
import { Enemy } from '../entities/Enemy';
import { Projectile } from '../entities/Projectile';
import { Tower } from '../entities/Tower';
import { VimEngine } from '../vim/VimEngine';
import { BackgroundTextSystem } from './BackgroundTextSystem';
import { CombatSystem } from './CombatSystem';
import { EnemySystem } from './EnemySystem';
import { TowerSystem } from './TowerSystem';

const CELL = 20;
const GUTTER = 80;

/** Stands in for Phaser drawing; the game rules under test never read from it. */
function fakeScene(): Scene {
	const shape = () => {
		const s: Record<string, unknown> = { x: 0, y: 0, destroy() {} };
		for (const m of ['setOrigin', 'setDepth', 'setColor', 'setPosition', 'setText', 'setStrokeStyle']) s[m] = () => s;
		s.setAlpha = (alpha: number) => { s.alpha = alpha; return s; };
		return s;
	};
	return {
		add: { text: shape, rectangle: shape, circle: shape, line: shape },
		tweens: { add() {}, killTweensOf() {} },
		time: { now: 0 },
		cameras: { main: { shake() {} } },
	} as unknown as Scene;
}

function world(energy = 50) {
	const scene = fakeScene();
	const vim = new VimEngine();
	const state = new GameState();
	state.energy = energy;
	const towers = new TowerSystem(scene, vim, GUTTER, CELL, CELL, state, 30);
	const combat = new CombatSystem(scene, state, towers);
	const enemies = new EnemySystem(scene, state, GUTTER, CELL, CELL);
	enemies.setTowerProvider(() => towers.activeTowers);
	vim.onEnergyCost = amount => state.tryConsumeEnergy(amount);
	vim.onRenderAll = () => towers.scanAll();
	vim.onRenderRow = row => towers.scanRow(row);
	const press = (...keys: string[]) => {
		for (const key of keys) {
			vim.handleKeyDown({ key } as KeyboardEvent);
			vim.handleKeyUp({ key } as KeyboardEvent);
		}
	};
	const enemyAt = (col: number, row: number, hp = 1) =>
		new Enemy(scene, GUTTER + col * CELL + 10, row * CELL + 10, 0, hp, 0, CELL, CELL, GUTTER);
	return { scene, vim, state, towers, combat, enemies, press, enemyAt };
}

const towerAt = (list: Tower[], col: number, row: number) => list.find(t => t.col === col && t.row === row);

describe('energy', () => {
	test('x is free', () => {
		const w = world(50);
		w.vim.lines[0] = 'abcdef';
		w.press('x', 'x', 'x');
		expect(w.state.energy).toBe(50);
	});

	test('D and d$ cost the same', () => {
		const spent = [['D'], ['d', '$']].map(keys => {
			const w = world(500);
			w.vim.lines[0] = 'q'.repeat(40);
			w.press(...keys);
			return 500 - w.state.energy;
		});
		expect(spent).toEqual([40, 40]);
	});

	test('copying costs 5', () => {
		const w = world(50);
		w.vim.lines[0] = 'abcdef';
		w.press('v', 'l', 'y');
		expect(w.state.energy).toBe(45);
	});

	test('copying blank cells is free, because nothing is copied', () => {
		const w = world(50);
		w.press('v', 'l', 'y');
		expect(w.state.energy).toBe(50);
	});

	test('a cut tower can be pasted elsewhere', () => {
		const w = world(500);
		w.vim.cursorCol = 30;
		w.vim.cursorRow = 5;
		w.press('v', 'l', 'l', 'l', 'l', 'j', 'j', 'd');
		expect(towerAt(w.towers.activeTowers, 30, 5)).toBeUndefined();
		w.vim.cursorCol = 2;
		w.press('P');
		expect(towerAt(w.towers.activeTowers, 2, 5)?.type.name).toBe('Sniper Tower');
	});
});

test.each([
	['one column too wide', ['v', 'l', 'l', 'l', 'l', 'j', 'j', 'y'], 0],
	['one row too high', ['k', 'v', 'l', 'l', 'j', 'j', 'j', 'y'], 1]
])('copying a tower with a selection %s copies a working tower', (_name, select, rowsAbove) => {
	const w = world(500);
	w.vim.lines[4] = 'x'.repeat(60);
	w.vim.lines[5] = w.vim.lines[5].padEnd(60, 'x');
	w.vim.cursorRow = 5;
	w.vim.cursorCol = 31; // the first column with something in it
	w.press(...select);
	w.vim.cursorRow = 40;
	w.vim.cursorCol = 10;
	w.press('P');
	expect(towerAt(w.towers.activeTowers, 10, 40 + rowsAbove)?.type.name).toBe('Sniper Tower');
	expect(w.state.towerCount).toBe(4);
});

test('a tower typed by hand works once its last row is typed', () => {
	const w = world(500);
	['  *  ', ' * * ', '* O *', ' * * ', '  *  '].forEach((line, i) => {
		w.vim.cursorRow = 40 + i;
		w.vim.cursorCol = 10;
		w.press('i', ...line, 'Escape');
	});
	expect(towerAt(w.towers.activeTowers, 10, 40)?.type.name).toBe('Pulse Tower');
});

describe('overlapping towers', () => {
	test.each([['one column right', 61, 5], ['one row up', 60, 4]])('pasting %s keeps the new tower protected', (_name, col, row) => {
		const w = world(500);
		w.vim.onPaste!(5, 60, 's');
		w.vim.onPaste!(row, col, 's');
		const enemy = w.enemyAt(col + 2, row + 1, 5);
		for (let r = 0; r < 3; r++) for (let c = 0; c < 5; c++) expect(w.towers.isPartOfTower(col + c, row + r)).toBe(true);
		w.combat.update(1, [enemy]);
		expect(towerAt(w.towers.activeTowers, col, row)?.currentHp).toBe(2);
	});
});

test('killing an enemy by moving through it counts as a kill', () => {
	const w = world(50);
	w.vim.lines[0] = 'aaaaaaaaaaaa bbb';
	for (let col = 0; col < 16; col++) w.vim.buffer.setBackground(0, col, true); // background text does not hurt enemies
	const enemy = w.enemyAt(5, 0);
	w.combat.update(0, [enemy]);
	w.press('w');
	expect(enemy.isDead).toBe(true);
	expect([w.state.kills, w.state.energy]).toEqual([1, 51]);
});

describe('projectiles', () => {
	test.each([60, 30, 10])('do not jump over an enemy at %i fps', fps => {
		const w = world();
		for (let offset = 0; offset < 100; offset += 3) {
			const enemy = w.enemyAt(10, 0, 5);
			enemy.x += offset;
			const shot = new Projectile(w.scene, GUTTER, 10, enemy.x, 10, 1000, 1, 400, () => {});
			while (!shot.isDead) shot.update(1000 / fps, [enemy]);
			expect(enemy.hp).toBe(4);
		}
	});

	test('hit the first enemy in their path', () => {
		const w = world();
		const near = w.enemyAt(3, 0, 5);
		const far = w.enemyAt(6, 0, 5);
		const shot = new Projectile(w.scene, GUTTER, 10, far.x, 10, 1000, 1, 400, () => {});
		while (!shot.isDead) shot.update(200, [far, near]);
		expect([near.hp, far.hp]).toEqual([4, 5]);
	});
});

test.each([0, 2_000, 100_000])('towers are attacked even when the view is %i px away', scrollY => {
	const w = world();
	for (let t = 0; t < 180_000 && !w.state.isGameOver; t += 16) {
		w.state.update(16);
		w.enemies.update(16, 0, scrollY, 1280, 720);
		w.towers.update(16);
		w.combat.update(16, w.enemies.activeEnemies);
	}
	expect(w.state.isGameOver).toBe(true);
});

describe('background text', () => {
	const longestWord = 9; // "interface"

	test('keeps appearing while the view moves right one column at a time', () => {
		const vim = new VimEngine();
		const background = new BackgroundTextSystem(vim);
		background.ensureVisiblePopulated(0, 3, 100);
		for (let col = 101; col < 900; col++) background.ensureVisiblePopulated(0, 3, col);
		for (const line of vim.lines.slice(0, 4)) expect(line.slice(600, 890)).toMatch(/\w/);
	});

	test('never joins two words, however often it is extended', () => {
		const vim = new VimEngine();
		const background = new BackgroundTextSystem(vim);
		for (let col = 50; col < 2000; col += 50) background.ensureVisiblePopulated(0, 9, col);
		for (const line of vim.lines.slice(0, 10)) {
			for (const word of line.trim().split(/\s+/)) expect(word.length).toBeLessThanOrEqual(longestWord);
		}
	});
});

test('an enemy hit again while flashing becomes fully visible afterwards', () => {
	const w = world();
	const enemy = w.enemyAt(5, 5, 9);
	enemy.takeDamage(1);
	const body = (enemy as unknown as { body: { alpha: number } }).body;
	body.alpha = 0.4; // halfway through the first flash
	enemy.takeDamage(1);
	expect(body.alpha).toBe(1);
});

describe('pasted text that is not a tower', () => {
	const paste = (text: string) => {
		const w = world(500);
		w.vim.lines[20] = text;
		w.vim.cursorRow = 20;
		w.press('v', '$', 'y', 'o', 'Escape', 'P');
		return w;
	};

	test('is ordinary text, not something enemies attack', () => {
		const w = paste('abc');
		expect(w.vim.lines[21].trim()).toBe('abc');
		expect(w.towers.activeTowers.length).toBe(3);
	});

	test('does not turn matching letters elsewhere into towers', () => {
		const w = paste('s');
		w.press('o', 'i', 's', 's', 's', 'Escape');
		expect(w.towers.activeTowers.length).toBe(3);
	});
});

test('a destroyed tower does not damage the cells of an overlapping one', () => {
	const w = world(500);
	w.vim.cursorRow = 40;
	w.vim.cursorCol = 10;
	w.press('"', 'p', 'P');
	w.press('j', 'j', 'j', 'j', '"', 'p', 'P'); // the lowest star of one is the highest of the other
	const [first, second] = [towerAt(w.towers.activeTowers, 10, 40)!, towerAt(w.towers.activeTowers, 10, 44)!];
	w.towers.towerTakeDamage(first, 99);
	second.type.pattern.forEach((line, r) => [...line].forEach((char, c) => {
		if (char !== ' ') expect(w.vim.isBackground(second.row + r, second.col + c)).toBe(false);
	}));
});

describe('attacks', () => {
	const attack = (keys: string[], col: number, row: number, hp = 5) => {
		const w = world(500);
		w.vim.getViewport = () => ({ startCol: 0, endCol: 40, startRow: 0, endRow: 40 });
		w.vim.lines[10] = 'q'.repeat(100);
		w.vim.lines[11] = 'q'.repeat(100);
		w.vim.cursorRow = 10;
		const enemy = w.enemyAt(col, row, hp);
		w.vim.buffer.setChar(row, col, ' ');
		w.combat.update(0, [enemy]);
		w.press(...keys);
		return { ...w, enemy };
	};

	test('dj hits enemies anywhere on both rows', () => expect(attack(['d', 'j'], 30, 11).enemy.isDead).toBe(true));
	test('dj leaves text outside the view alone, as dd does', () => {
		expect(attack(['d', 'j'], 30, 11).vim.lines[10].trim()).toBe('q'.repeat(60));
	});
	test('deleting a selection costs as much as deleting the same letters with d', () => {
		expect(500 - attack(['v', '9', 'l', 'd'], 30, 11).state.energy).toBe(10);
	});
	test('a selection that is too expensive stays', () => {
		const w = world(5);
		w.vim.lines[10] = 'q'.repeat(20);
		w.vim.cursorRow = 10;
		w.press('v', '9', 'l', 'd');
		expect(w.vim.lines[10]).toBe('q'.repeat(20));
		expect(w.state.energy).toBe(5);
	});
	test('deleting costs energy per character, blanks included', () => {
		const w = world(500);
		w.vim.lines[10] = 'ab      cd';
		w.vim.cursorRow = 10;
		w.press('d', 'w');
		expect(500 - w.state.energy).toBe(8);
	});
	test('searching for an enemy outside the map keeps the cursor on the map', () => {
		const w = world();
		const enemy = w.enemyAt(-3, -2, 5);
		enemy.setLabel('x');
		w.combat.update(0, [enemy]);
		w.press('/', 'x', 'Enter');
		expect(enemy.isDead).toBe(true);
		expect([w.vim.cursorRow, w.vim.cursorCol]).toEqual([0, 0]);
	});
});
