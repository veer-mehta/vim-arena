import { Scene } from 'phaser';
import { describe, expect, test } from 'vitest';
import { GameState } from '../GameState';
import { Enemy } from '../entities/Enemy';
import { Projectile } from '../entities/Projectile';
import { Tower } from '../entities/Tower';
import { VimEngine } from '../vim/VimEngine';
import { CombatSystem } from './CombatSystem';
import { EnemySystem } from './EnemySystem';
import { TowerSystem } from './TowerSystem';

const CELL = 20;
const GUTTER = 80;

/** Stands in for Phaser drawing; the game rules under test never read from it. */
function fakeScene(): Scene {
	const shape = () => {
		const s: Record<string, unknown> = { x: 0, y: 0, destroy() {} };
		for (const m of ['setOrigin', 'setDepth', 'setColor', 'setPosition']) s[m] = () => s;
		return s;
	};
	return {
		add: { text: shape, rectangle: shape, circle: shape, line: shape },
		tweens: { add() {} },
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
