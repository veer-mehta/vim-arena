export interface TowerType {
	readonly name: string;
	readonly maxHp: number;
	readonly damage: number;
	readonly range: number;
	readonly fireRate: number;
	readonly projectileSpeed: number;
	readonly color: number;
	readonly pattern: string[];
	readonly isAoe?: boolean;
	readonly explosionRadius?: number;
}

export const TOWER_TYPES: Record<string, TowerType> = {
	'sniper': {
		name: 'Sniper Tower',
		maxHp: 3,
		damage: 1,
		range: 400,
		fireRate: 1.0,
		projectileSpeed: 1000,
		color: 0xffffff,
		pattern: [
			'  |  ',
			'  •  ',
			' / \\ '
		]
	},
	'rapid': {
		name: 'Rapid Tower',
		maxHp: 3,
		damage: 1,
		range: 120,
		fireRate: 4.0,
		projectileSpeed: 800,
		color: 0xe6b800,
		pattern: [
			' / \\ ',
			'  •  ',
			' \\ / '
		]
	},
	'pulse': {
		name: 'Pulse Tower',
		maxHp: 4,
		damage: 1,
		range: 250,
		fireRate: 2.5,
		projectileSpeed: 1200,
		color: 0xb32d2d,
		isAoe: true,
		pattern: [
			'  *  ',
			' * * ',
			'* O *',
			' * * ',
			'  *  '
		]
	},
	'bomb': {
		name: 'Bomb Tower',
		maxHp: 4,
		damage: 2,
		range: 220,
		fireRate: 0.5,
		projectileSpeed: 300,
		color: 0xff7733,
		explosionRadius: 64,
		pattern: [
			' (o) ',
			'  •  ',
			' [B] '
		]
	}
};

export function isPatternAt(lines: string[], row: number, col: number, pattern: string[]): boolean {
	return pattern.every((patternLine, r) => (lines[row + r] ?? '').startsWith(patternLine, col));
}

export function getBaseCost(pattern: string[]): number {
	return Math.max(...pattern.map(line => line.length)) * pattern.length;
}
