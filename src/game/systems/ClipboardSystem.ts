import { TowerType, TOWER_TYPES, getBaseCost, isPatternAt } from '../entities/TowerTypes';
import { GameState } from '../GameState';

const COPY_COST = 5;

export interface ClipboardEntry {
	towerType: TowerType;
	pattern: string[];
	baseEnergyCost: number;
}

export class ClipboardSystem {
	private unnamedRegister: ClipboardEntry | null = null;
	private namedRegisters: Map<string, ClipboardEntry> = new Map();

	constructor(private gameState: GameState) {
		const defaultTowers: Array<[string, string]> = [
			['sniper', 's'],
			['rapid', 'r'],
			['pulse', 'p'],
			['bomb', 'b'],
		];
		for (const [id, reg] of defaultTowers) {
			const t = TOWER_TYPES[id];
			if (t) {
				const entry = {
					towerType: t,
					pattern: [...t.pattern],
					baseEnergyCost: getBaseCost(t.pattern)
				};
				this.namedRegisters.set(reg, entry);
			}
		}
	}

	getEntryCost(entry: ClipboardEntry): number {
		if (entry.baseEnergyCost === 0) return 0;
		return entry.baseEnergyCost + this.gameState.priceIncrease;
	}

	private cropPattern(p: string[]): string[] {
		if (p.length === 0) return [];
		// Remove empty rows from top/bottom
		let top = 0;
		while (top < p.length && p[top].trim() === '') top++;
		let bottom = p.length - 1;
		while (bottom >= top && p[bottom].trim() === '') bottom--;
		if (top > bottom) return [];

		const rows = p.slice(top, bottom + 1);
		// Find min leading spaces and max end across all non-empty rows
		let minLeading = Infinity;
		let maxEnd = 0;
		for (const row of rows) {
			const trimmedStart = row.trimStart();
			if (trimmedStart.length > 0) {
				minLeading = Math.min(minLeading, row.length - trimmedStart.length);
			}
			const trimmedEnd = row.trimEnd();
			if (trimmedEnd.length > 0) {
				maxEnd = Math.max(maxEnd, trimmedEnd.length);
			}
		}

		if (minLeading === Infinity) minLeading = 0;
		if (maxEnd <= minLeading) maxEnd = minLeading + 1;

		const targetWidth = maxEnd - minLeading;
		return rows.map(row => {
			const slice = row.slice(minLeading, maxEnd);
			return slice.padEnd(targetWidth, ' ');
		});
	}

	/** Stores a pattern for pasting. Copying costs energy; text the player cut out is already theirs. */
	yankPattern(pattern: string[], register: string, isCut: boolean): boolean {
		const croppedYank = this.cropPattern(pattern);
		if (croppedYank.length === 0) return false;
		if (!isCut && !this.gameState.tryConsumeEnergy(COPY_COST)) return false;

		const known = Object.values(TOWER_TYPES).find(t => {
			const croppedT = this.cropPattern(t.pattern);
			if (croppedT.length !== croppedYank.length) return false;
			return croppedT.every((line, i) => line === croppedYank[i]);
		});

		// Towers have blank side columns, which cropping removes; without them the copy would not work as a tower
		const padded = croppedYank.map(line => ` ${line} `);
		const hasTower = Object.values(TOWER_TYPES).some(t =>
			padded.some((line, row) => [...line].some((_, col) => isPatternAt(padded, row, col, t.pattern)))
		);

		const towerType: TowerType = known ?? {
			name: 'Copied text',
			maxHp: 1,
			damage: 0,
			range: 0,
			fireRate: 0,
			projectileSpeed: 0,
			color: 0x888888,
			pattern: hasTower ? padded : croppedYank,
		};

		const entry = { towerType, pattern: croppedYank, baseEnergyCost: getBaseCost(croppedYank) };
		this.unnamedRegister = entry;
		if (register !== '"') {
			this.namedRegisters.set(register, entry);
		}
		return true;
	}

	useEntry(register: string): ClipboardEntry | null {
		const entry = register === '"' ? this.unnamedRegister : this.namedRegisters.get(register);
		if (entry && this.gameState.tryConsumeEnergy(this.getEntryCost(entry))) {
			return entry;
		}
		return null;
	}

	getRegisters(): Map<string, ClipboardEntry> {
		return this.namedRegisters;
	}

	getUnnamed(): ClipboardEntry | null {
		return this.unnamedRegister;
	}
}
