/** `crash` is an enemy that reached a tower and died hitting it. */
export type KillSource = 'tower' | 'player' | 'ultimate' | 'crash';

const COMBO_MS = 2500;
const MAX_COMBO_ENERGY = 3;
const DIFFICULTY_PER_WAVE = 0.45;

export class GameState {
	public kills: number = 0;
	public readonly killsBy: Record<KillSource, number> = { tower: 0, player: 0, ultimate: 0, crash: 0 };
	/** Kills by the player's own keys, each shortly after the one before. */
	public combo: number = 0;
	public bestCombo: number = 0;
	public goldWords: number = 0;
	/** 0 until the first wave starts. */
	public wave: number = 0;
	public towersBuilt: number = 0;
	public towersLost: number = 0;
	public ultimatesUsed: number = 0;
	/** Off in the tutorial, which starts without towers. */
	public canLose: boolean = true;
	public elapsedSeconds: number = 0;
	public isGameOver: boolean = false;
	public towerCount: number = 0;
	public energy: number = 50;
	public readonly ULTIMATE_COST: number = 20;

	public onGameOver?: () => void;
	public onKill?: (source: KillSource) => void;

	private comboLeft: number = 0;

	get difficulty(): number {
		return 1 + Math.max(0, this.wave - 1) * DIFFICULTY_PER_WAVE;
	}

	/** Added to the price of every tower; grows as the game goes on. */
	get priceIncrease(): number {
		return Math.floor(this.elapsedSeconds / 120) * 5;
	}

	update(delta: number): void {
		if (this.isGameOver) return;
		this.elapsedSeconds += delta / 1000;
		this.comboLeft -= delta;
		if (this.comboLeft <= 0) this.combo = 0;
	}

	setTowerCount(count: number): void {
		this.towerCount = count;
		if (count === 0 && this.canLose) {
			this.isGameOver = true;
			this.onGameOver?.();
		}
	}

	addKill(source: KillSource): void {
		this.killsBy[source] += 1;
		this.kills += 1;
		this.energy += 1;
		if (source === 'player') {
			this.combo += 1;
			this.comboLeft = COMBO_MS;
			this.bestCombo = Math.max(this.bestCombo, this.combo);
			this.energy += Math.min(MAX_COMBO_ENERGY, Math.floor(this.combo / 3));
		}
		this.onKill?.(source);
	}

	tryConsumeEnergy(amount: number): boolean {
		if (this.energy >= amount) {
			this.energy -= amount;
			return true;
		}
		return false;
	}

	tryUltimate(): boolean {
		if (!this.tryConsumeEnergy(this.ULTIMATE_COST)) return false;
		this.ultimatesUsed += 1;
		return true;
	}
}
