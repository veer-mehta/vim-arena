export interface TowerType {
	readonly name: string;
	readonly maxHp: number;
	readonly damage: number;
	readonly range: number;           // pixels
	readonly fireRate: number;        // shots per second
	readonly projectileSpeed: number; // px per second
	readonly color: number;           // hex tint for HP bar
	readonly pattern: string[];       // multi-character pattern
	readonly isAoe?: boolean;         // true if attacks deal AoE damage
	readonly explosionRadius?: number; // optional explosion radius for bomb projectile
}

// Tower patterns based on the provided image
export const TOWER_TYPES: Record<string, TowerType> = {
	'sniper': {
		name: 'Sniper Tower',
		maxHp: 3,
		damage: 1,
		range: 400,
		fireRate: 1.0,        // faster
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
		fireRate: 4.0,        // machine gun
		projectileSpeed: 800,
		color: 0xe6b800,      // Yellow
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
		color: 0xb32d2d,      // Dull Red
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

/** Energy to build a pattern: one per cell of its bounding box. */
export function getBaseCost(pattern: string[]): number {
	return Math.max(...pattern.map(line => line.length)) * pattern.length;
}
