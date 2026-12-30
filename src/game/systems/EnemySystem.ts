import { Scene } from 'phaser';
import { Enemy } from '../entities/Enemy';
import { GameState } from '../GameState';
import { Tower } from '../entities/Tower';

const BREAK_MS = 5_000;
const FIRST_BREAK_MS = 2_000;
const BOSS_EVERY = 5;
const BOSS_WORDS = ['segfault', 'deadlock', 'overflow', 'memoryleak', 'nullpointer', 'infiniteloop'];
export const WAVE_ENERGY = 10;
export const BOSS_WAVE_ENERGY = 30;

export class EnemySystem {
    private readonly scene: Scene;
    private readonly gameState: GameState;
    private readonly gutterWidth: number;
    private readonly fontWidth: number;
    private readonly fontHeight: number;

    public spawnEnabled: boolean = true;
    /** `boss` is its word, or null in a wave without one. */
    public onWaveStart?: (wave: number, boss: string | null) => void;
    public onWaveCleared?: (wave: number, energy: number) => void;
    private enemies: Enemy[] = [];
    private spawnTimer: number = 0;
    private leftToSpawn: number = 0;
    private nextBoss: string | null = null;
    private breakLeft: number = FIRST_BREAK_MS;
    /** Between two waves, and before the first. */
    public isBreak: boolean = true;
    private getTowers: () => Tower[] = () => [];

    constructor(scene: Scene, gameState: GameState, gutterWidth: number, fontWidth: number, fontHeight: number) {
        this.scene = scene;
        this.gameState = gameState;
        this.gutterWidth = gutterWidth;
        this.fontWidth = fontWidth;
        this.fontHeight = fontHeight;
    }

    setTowerProvider(fn: () => Tower[]): void {
        this.getTowers = fn;
    }

    get activeEnemies(): Enemy[] { return this.enemies; }

    /** How many enemies this wave has; before the first wave, that of the first. */
    get waveSize(): number { return 5 + Math.max(1, this.gameState.wave) * 3; }

    update(delta: number, scrollX: number, scrollY: number, vpW: number, vpH: number): void {
        if (this.spawnEnabled) this.updateWave(delta, scrollX, scrollY, vpW, vpH);

        for (const e of this.enemies) e.update(delta);

        // Point each enemy toward the nearest non-wall combat tower
        const towers = this.getTowers();
        if (towers.length > 0) {
            for (const e of this.enemies) {
                const nearest = this.findNearestTower(e, towers);
                if (nearest) e.setTarget(nearest.worldX, nearest.worldY);
            }
        }

        for (let i = this.enemies.length - 1; i >= 0; i--) {
            if (this.enemies[i].isDead) this.enemies.splice(i, 1);
        }
    }

    private updateWave(delta: number, scrollX: number, scrollY: number, vpW: number, vpH: number): void {
        if (this.isBreak) {
            this.breakLeft -= delta;
            if (this.breakLeft <= 0) this.startWave();
            return;
        }
        if (this.leftToSpawn === 0) {
            if (this.enemies.length === 0) this.finishWave();
            return;
        }

        this.spawnTimer -= delta;
        if (this.spawnTimer > 0 || this.enemies.length >= 35) return;
        const diff = this.gameState.difficulty;
        this.spawnTimer = Math.max(400, 2000 / diff);
        this.leftToSpawn -= 1;

        // Attack a tower outside the view where it stands, or scrolling away would keep it safe
        const towers = this.getTowers();
        const target = towers[Math.floor(Math.random() * towers.length)];
        const isInView = !target || (
            target.worldX >= scrollX && target.worldX <= scrollX + vpW &&
            target.worldY >= scrollY && target.worldY <= scrollY + vpH
        );
        if (isInView) this.spawnEnemy(scrollX, scrollY, vpW, vpH, diff);
        else this.spawnEnemy(target.worldX - vpW / 2, target.worldY - vpH / 2, vpW, vpH, diff);
    }

    private startWave(): void {
        this.isBreak = false;
        this.spawnTimer = 0;
        this.gameState.wave += 1;
        const { wave } = this.gameState;
        this.leftToSpawn = this.waveSize;
        this.nextBoss = wave % BOSS_EVERY === 0 ? BOSS_WORDS[Math.floor(Math.random() * BOSS_WORDS.length)] : null;
        this.onWaveStart?.(wave, this.nextBoss);
    }

    private finishWave(): void {
        this.isBreak = true;
        this.breakLeft = BREAK_MS;
        const { wave } = this.gameState;
        const energy = wave % BOSS_EVERY === 0 ? BOSS_WAVE_ENERGY : WAVE_ENERGY;
        this.gameState.energy += energy;
        for (const tower of this.getTowers()) tower.repair();
        this.onWaveCleared?.(wave, energy);
    }

    private findNearestTower(enemy: Enemy, towers: Tower[]): Tower | null {
        let nearest: Tower | null = null;
        let nearestDist = Infinity;
        for (const t of towers) {
            if (t.isDead) continue;
            const d = Math.hypot(enemy.x - t.worldX, enemy.y - t.worldY);
            if (d < nearestDist) { nearestDist = d; nearest = t; }
        }
        return nearest;
    }

    private spawnEnemy(scrollX: number, scrollY: number, vpW: number, vpH: number, diff: number): void {
        const margin = 40;
        const cols = Math.max(1, Math.floor((vpW - this.gutterWidth) / this.fontWidth));
        const rows = Math.max(1, Math.floor(vpH / this.fontHeight));
        const rndColX = () => scrollX + this.gutterWidth + Math.floor(Math.random() * cols) * this.fontWidth + this.fontWidth / 2;
        const rndRowY = () => scrollY + Math.floor(Math.random() * rows) * this.fontHeight + this.fontHeight / 2;

        let x = 0, y = 0;
        switch (Math.floor(Math.random() * 4)) {
            case 0: x = scrollX + this.gutterWidth - margin; y = rndRowY(); break; // left
            case 1: x = scrollX + vpW + margin;               y = rndRowY(); break; // right
            case 2: x = rndColX(); y = scrollY - margin;                     break; // top
            case 3: x = rndColX(); y = scrollY + vpH + margin;               break; // bottom
        }

        const baseSpeed = 90 * Math.sqrt(diff);
        if (this.nextBoss) {
            this.addBoss(x, y, baseSpeed * 0.3, this.nextBoss.length * 3 * this.gameState.wave, this.nextBoss);
            this.nextBoss = null;
            return;
        }
        let speed = baseSpeed;
        let hp = 1 + Math.floor((diff - 1) * 1.2);
        let color = 0xbf616a;

        const r = Math.random();
        if (diff > 1.5 && r < 0.25) {
            speed = baseSpeed * 1.8; hp = Math.max(1, Math.floor(hp * 0.5)); color = 0xa3be8c;
        } else if (diff > 2.0 && r > 0.75) {
            speed = baseSpeed * 0.4; hp = Math.max(3, hp * 3);               color = 0x81a1c1;
        }

        this.addEnemy(x, y, speed, hp, color);
    }

    addBoss(x: number, y: number, speed: number, hp: number, word: string): Enemy {
        return this.addEnemy(x, y, speed, hp, 0xe04a3f, word);
    }

    addEnemy(x: number, y: number, speed: number, hp: number, color: number = 0xbf616a, word: string = ''): Enemy {
        const enemy = new Enemy(this.scene, x, y, speed, hp, color, this.fontWidth, this.fontHeight, this.gutterWidth, word);
        this.enemies.push(enemy);
        return enemy;
    }

    destroy(): void {
        for (const e of this.enemies) e.destroy();
        this.enemies = [];
    }
}
