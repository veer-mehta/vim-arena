import { GameState } from './GameState';
import { TOWER_TYPES, getBaseCost } from './entities/TowerTypes';

/** One piece of advice for the next game, based on how this one went. */
export function getTip(state: GameState): string {
	const towerCost = getBaseCost(TOWER_TYPES.sniper.pattern) + state.priceIncrease;

	if (state.ultimatesUsed === 0 && state.energy >= state.ULTIMATE_COST) {
		return `${state.energy} energy left over. Use :ult to destroy every enemy at once.`;
	}
	if (state.energy >= towerCost) {
		return `${state.energy} energy left over. Use "sp to build another tower.`;
	}
	if (state.killsBy.player === 0) {
		return 'You can attack too. w and b hit every enemy you pass.';
	}
	if (state.killsBy.crash > state.killsBy.tower) {
		return 'Many enemies reached a tower. Build towers closer together.';
	}
	if (state.goldWords === 0) {
		return 'Delete gold words before they fade. Each one gives 20 energy.';
	}
	if (state.bestCombo < 3) {
		return 'Kill 3 enemies quickly with your own keys to earn extra energy.';
	}
	return 'Tower prices rise every 2 minutes. Build early.';
}
