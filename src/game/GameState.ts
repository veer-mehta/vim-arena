export class GameState {
	public kills: number = 0;
	public elapsedSeconds: number = 0;
	public isGameOver: boolean = false;
	public towerCount: number = 0;
	public energy: number = 50;
	public readonly ULTIMATE_COST: number = 20;

	public onGameOver?: () => void;

	get difficulty(): number {
		return 1 + this.elapsedSeconds / 20;
	}

	update(delta: number): void {
		if (this.isGameOver) return;
		this.elapsedSeconds += delta / 1000;
	}

	setTowerCount(count: number): void {
		this.towerCount = count;
		if (count === 0) {
			this.isGameOver = true;
			this.onGameOver?.();
		}
	}

	addKill(): void {
		this.kills += 1;
		this.energy += 1;
	}

	tryConsumeEnergy(amount: number): boolean {
		if (this.energy >= amount) {
			this.energy -= amount;
			return true;
		}
		return false;
	}

	tryUltimate(): boolean {
		return this.tryConsumeEnergy(this.ULTIMATE_COST);
	}
}
