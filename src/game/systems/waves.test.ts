import { Scene } from 'phaser';
import { describe, expect, test } from 'vitest';
import { GameState } from '../GameState';
import { VimEngine } from '../vim/VimEngine';
import { BonusSystem, BONUS_ENERGY } from './BonusSystem';
import { CombatSystem } from './CombatSystem';
import { EnemySystem } from './EnemySystem';
import { TowerSystem } from './TowerSystem';

const CELL = 16;
const GUTTER = 80;

function world() {
	const shape = () => new Proxy({ x: 0, y: 0 } as Record<string, unknown>, {
		get: (target, key) => (key in target ? target[key as string] : () => shape()),
	});
	const scene = {
		add: new Proxy({}, { get: () => shape }),
		tweens: { add() {}, killTweensOf() {} },
		time: { now: 0 },
		cameras: { main: { zoom: 1, shake() {} } },
	} as unknown as Scene;
	const vim = new VimEngine();
	const state = new GameState();
	const towers = new TowerSystem(scene, vim, GUTTER, CELL, CELL, state, 30);
	const combat = new CombatSystem(scene, state, towers);
	const enemies = new EnemySystem(scene, state, GUTTER, CELL, CELL);
	const bonus = new BonusSystem(scene, vim, state, GUTTER, CELL, CELL);
	enemies.setTowerProvider(() => towers.activeTowers);
	vim.onEnergyCost = amount => state.tryConsumeEnergy(amount);
	vim.getViewport = () => ({ startCol: 0, endCol: 60, startRow: 0, endRow: 40 });
	const press = (...keys: string[]) => {
		for (const key of keys) {
			vim.handleKeyDown({ key } as KeyboardEvent);
			vim.handleKeyUp({ key } as KeyboardEvent);
		}
	};
	const spawn = (seconds: number) => {
		for (let t = 0; t < seconds; t += 0.05) enemies.update(50, 0, 0, 1280, 800);
	};
	const killAll = () => {
		for (const enemy of enemies.activeEnemies) enemy.takeDamage(9999);
	};
	return { vim, state, towers, combat, enemies, bonus, press, spawn, killAll };
}

describe('waves', () => {
	test('the next wave comes only after this one is beaten, and beating it gives energy', () => {
		const w = world();
		w.enemies.setTowerProvider(() => []);
		w.spawn(60);
		expect(w.state.wave).toBe(1);
		const energy = w.state.energy;
		w.killAll();
		w.spawn(0.1);
		expect(w.state.energy).toBeGreaterThan(energy);
		expect(w.enemies.activeEnemies.length).toBe(0);
		w.spawn(6);
		expect(w.state.wave).toBe(2);
	});

	test('beating a wave repairs the towers', () => {
		const w = world();
		const [tower] = w.towers.activeTowers;
		w.enemies.setTowerProvider(() => []);
		w.spawn(60);
		w.towers.towerTakeDamage(tower, 1);
		expect(tower.currentHp).toBe(tower.type.maxHp - 1);
		w.enemies.setTowerProvider(() => w.towers.activeTowers);
		w.killAll();
		w.spawn(0.1);
		expect(tower.currentHp).toBe(tower.type.maxHp);
	});

	test('every fifth wave has one boss, a word that loses letters as it is hurt', () => {
		const w = world();
		w.enemies.setTowerProvider(() => []);
		const names: Array<string | null> = [];
		w.enemies.onWaveStart = (_wave, boss) => { names.push(boss); };
		for (let i = 0; i < 9; i++) { w.spawn(60); w.killAll(); }
		w.spawn(60);
		expect(names.length).toBeGreaterThanOrEqual(10);
		names.slice(0, 10).forEach((name, i) => expect(name !== null).toBe((i + 1) % 5 === 0));
		const boss = w.enemies.activeEnemies.find(enemy => enemy.isBoss)!;
		const letters = boss.cells.length;
		boss.takeDamage(boss.maxHp / 2);
		expect(boss.cells.length).toBe(Math.ceil(letters / 2));
	});

	test('a boss is hit through any of its letters', () => {
		const w = world();
		w.vim.lines[10] = '';
		const boss = w.enemies.addBoss(GUTTER + 6 * CELL, 10 * CELL + 1, 0, 100, 'umbrella');
		w.combat.update(0, [boss]);
		w.vim.lines[10] = 'x'.repeat(60);
		w.vim.cursorRow = 10;
		w.vim.cursorCol = boss.cells.col;
		w.press('d', 'l');
		expect(boss.hp).toBe(90);
		w.vim.cursorCol = boss.cells.col + boss.cells.length;
		w.press('d', 'l');
		expect(boss.hp).toBe(90);
	});

	test('a boss keeps its first letter in place, so the same keys hit it until it is gone', () => {
		const w = world();
		w.vim.lines[10] = '';
		const boss = w.enemies.addBoss(GUTTER + 6 * CELL + 8, 10 * CELL + 8, 0, 45, 'umbrella');
		w.combat.update(0, [boss]);
		w.vim.cursorRow = 10;
		w.vim.cursorCol = boss.cells.col;
		w.vim.lines[10] = 'word '.repeat(12);
		for (let i = 0; i < 5; i++) w.press('d', 'l');
		expect(boss.isDead).toBe(true);
	});

	test('searching a letter finds the enemy with that letter before a boss containing it', () => {
		const w = world();
		w.vim.lines[12] = '';
		const boss = w.enemies.addBoss(GUTTER + 6 * CELL, 200, 0, 100, 'umbrella');
		const enemy = w.enemies.addEnemy(GUTTER + 5 * CELL, 100, 0, 5);
		enemy.setLabel('b');
		w.combat.update(0, [boss, enemy]);
		w.press('/', 'b', 'Enter');
		expect([enemy.isDead, boss.hp]).toEqual([true, 100]);
		w.press('/', 'u', 'm', 'b', 'Enter');
		expect(boss.hp).toBe(90);
	});
});

describe('combos', () => {
	test('quick kills by the player give more and more energy', () => {
		const { state } = world();
		const gains = Array.from({ length: 12 }, () => {
			const before = state.energy;
			state.addKill('player');
			return state.energy - before;
		});
		expect(gains).toEqual([1, 1, 2, 2, 2, 3, 3, 3, 4, 4, 4, 4]);
		expect(state.bestCombo).toBe(12);
	});

	test('a pause ends the combo; kills by towers and the ultimate do not count', () => {
		const { state } = world();
		for (let i = 0; i < 5; i++) state.addKill('player');
		state.update(3000);
		expect(state.combo).toBe(0);
		const before = state.energy;
		for (let i = 0; i < 9; i++) state.addKill(i % 2 ? 'tower' : 'ultimate');
		expect([state.combo, state.energy - before]).toEqual([0, 9]);
	});
});

describe('gold words', () => {
	const withWord = () => {
		const w = world();
		for (let row = 0; row < 40; row++) {
			w.vim.lines[row] = 'aaaa bbbb cccc dddd eeee ffff gggg';
			for (let col = 0; col < 34; col++) w.vim.buffer.setBackground(row, col, true);
		}
		for (let t = 0; t < 12_000 && !w.bonus.word; t += 50) w.bonus.update(50);
		return w;
	};

	test('deleting one gives energy', () => {
		const w = withWord();
		const { row, col, text } = w.bonus.word!;
		w.vim.cursorRow = row;
		w.vim.cursorCol = col;
		const energy = w.state.energy;
		w.press('d', 'e');
		w.bonus.update(16);
		expect(w.bonus.word).toBeNull();
		expect(w.state.energy).toBe(energy - text.length + BONUS_ENERGY);
		expect(w.state.goldWords).toBe(1);
	});

	test('one that is not deleted fades without a reward', () => {
		const w = withWord();
		const energy = w.state.energy;
		w.bonus.update(20_000);
		expect([w.bonus.word, w.state.energy]).toEqual([null, energy]);
	});

	test('text the player typed never turns to gold', () => {
		const w = world();
		for (let row = 0; row < 40; row++) {
			w.vim.lines[row] = 'wall wall wall wall';
			for (let col = 0; col < 19; col++) w.vim.buffer.setBackground(row, col, false);
		}
		for (let t = 0; t < 30_000; t += 50) w.bonus.update(50);
		expect(w.bonus.word).toBeNull();
	});
});

describe('jumps over several lines', () => {
	const at = (row: number, col: number, hp = 5) => {
		const w = world();
		w.vim.lines = Array.from({ length: 30 }, (_, i) => (i % 5 === 4 ? '' : 'river stone maple (cloud)'));
		w.vim.lines.forEach((line, i) => [...line].forEach((_, c) => w.vim.buffer.setBackground(i, c, true)));
		const enemy = w.enemies.addEnemy(GUTTER + col * CELL + 8, row * CELL + 8, 0, hp);
		w.combat.update(0, w.enemies.activeEnemies);
		w.vim.cursorRow = 5;
		w.vim.cursorCol = 6;
		return { ...w, enemy };
	};

	test('} hits the whole paragraph it jumps, and nothing below', () => {
		const inside = at(7, 1);
		inside.press('}');
		expect(inside.enemy.hp).toBe(4);
		const below = at(12, 6);
		below.press('}');
		expect(below.enemy.hp).toBe(5);
	});

	test('* hits only what lies on the way', () => {
		const onTheWay = at(6, 6);
		onTheWay.press('*');
		expect(onTheWay.vim.cursorRow).toBe(6);
		expect(onTheWay.enemy.hp).toBe(4);
		const aside = at(6, 20);
		aside.press('*');
		expect(aside.enemy.hp).toBe(5);
	});

	test('moving down with a count still hits nothing', () => {
		const w = at(7, 6);
		w.press('5', 'j');
		expect(w.enemy.hp).toBe(5);
	});
});

test('in a csv file a single word turns to gold, not the whole line', () => {
	const w = world();
	for (let row = 0; row < 40; row++) {
		w.vim.lines[row] = 'aaaa,bbbb,cccc,dddd,eeee,ffff';
		for (let col = 0; col < 29; col++) w.vim.buffer.setBackground(row, col, true);
	}
	for (let t = 0; t < 12_000 && !w.bonus.word; t += 50) w.bonus.update(50);
	expect(w.bonus.word!.text).toMatch(/^(\w)\1{3}$/);
});
