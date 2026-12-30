import { Scene, GameObjects } from 'phaser';
import { Enemy } from './Enemy';

const HIT_RADIUS = 12;

export class Projectile {
    public x: number;
    public y: number;
    public isDead: boolean = false;

    private vx: number;
    private vy: number;
    private readonly damage: number;
    private readonly maxRange: number;
    private readonly explosionRadius: number;
    private readonly onEnemyKilled: () => void;
    private traveled: number = 0;
    private visual: GameObjects.Rectangle;
    private scene: Scene;

    constructor(
        scene: Scene,
        x: number,
        y: number,
        targetX: number,
        targetY: number,
        speed: number,
        damage: number,
        range: number,
        onEnemyKilled: () => void,
        explosionRadius: number = 0
    ) {
        this.scene = scene;
        this.x = x;
        this.y = y;
        this.damage = damage;
        this.maxRange = range;
        this.onEnemyKilled = onEnemyKilled;
        this.explosionRadius = explosionRadius;

        const angle = Math.atan2(targetY - y, targetX - x);
        this.vx = Math.cos(angle) * speed;
        this.vy = Math.sin(angle) * speed;

        const color = explosionRadius > 0 ? 0xff5533 : 0xffee44;
        const size = explosionRadius > 0 ? 10 : 6;
        this.visual = scene.add.rectangle(x, y, size, size, color).setDepth(25);
    }

    update(delta: number, enemies: Enemy[]): void {
        if (this.isDead) return;
        const dt = delta / 1000;
        const dx = this.vx * dt;
        const dy = this.vy * dt;
        const step = Math.hypot(dx, dy);

        // Check the whole path of this frame, not only its end: at low frame rates
        // one step is longer than an enemy is wide.
        let hit: Enemy | null = null;
        let hitAt = 1;
        for (const e of enemies) {
            if (e.isDead) continue;
            const along = step > 0 ? ((e.x - this.x) * dx + (e.y - this.y) * dy) / (step * step) : 0;
            const t = Math.min(1, Math.max(0, along));
            if (Math.hypot(e.x - (this.x + dx * t), e.y - (this.y + dy * t)) < HIT_RADIUS && (!hit || t < hitAt)) {
                hit = e;
                hitAt = t;
            }
        }

        this.x += dx * hitAt;
        this.y += dy * hitAt;
        this.traveled += step * hitAt;
        this.visual.setPosition(this.x, this.y);

        if (hit || this.traveled >= this.maxRange) this.explode(hit, enemies);
    }

    private explode(hit: Enemy | null, enemies: Enemy[]): void {
        this.isDead = true;
        this.visual.destroy();

        if (this.explosionRadius > 0) {
            const circle = this.scene.add.circle(this.x, this.y, this.explosionRadius, 0xff5533, 0.4).setDepth(20);
            this.scene.tweens.add({
                targets: circle,
                alpha: 0,
                radius: this.explosionRadius * 1.2,
                duration: 250,
                onComplete: () => circle.destroy()
            });

            for (const e of enemies) {
                if (e.isDead) continue;
                if (Math.hypot(e.x - this.x, e.y - this.y) <= this.explosionRadius && e.takeDamage(this.damage)) {
                    this.onEnemyKilled();
                }
            }
        } else if (hit?.takeDamage(this.damage)) {
            this.onEnemyKilled();
        }
    }

    destroy(): void {
        if (!this.isDead) {
            this.isDead = true;
            this.visual.destroy();
        }
    }
}
