import type { Scene, GameObjects } from 'phaser';
import { textStyle } from '../text';

export class Enemy {
	public x: number;
	public y: number;
	public readonly speed: number;
	public hp: number;
	public readonly maxHp: number;
	public readonly attackDamage: number;
	public readonly isBoss: boolean;
	public attackCooldown: number = 0;
	public isDead: boolean = false;
	public targetX: number;
	public targetY: number;
	public label: string | null = null;
	public frozen: boolean = false;

	private readonly color: number;
	private body: GameObjects.Text;
	private scene: Scene;
	private readonly word: string;

	constructor(scene: Scene, x: number, y: number, speed: number, maxHp: number = 1, color: number = 0xbf616a, private fontWidth: number = 10, private fontHeight: number = 20, private gutterWidth: number = 50, word: string = '') {
		this.scene = scene;
		this.x = x;
		this.y = y;
		this.speed = speed;
		this.maxHp = maxHp;
		this.hp = maxHp;
		this.targetX = x;
		this.targetY = y;
		this.isBoss = word !== '';
		this.attackDamage = this.isBoss ? 3 : 1;
		this.color = color;
		this.word = word;

		this.body = scene.add.text(x, y, ' ', {
			...textStyle(this.fontHeight, '#050505'),
			backgroundColor: `#${color.toString(16).padStart(6, '0')}`
		}).setOrigin(0, 0.5).setDepth(20);

		if (this.isBoss) this.setLabel(word);
		else if (Math.random() < 0.3) this.setLabel(String.fromCharCode(97 + Math.floor(Math.random() * 26)));
	}

	setTarget(x: number, y: number): void {
		this.targetX = x;
		this.targetY = y;
	}

	/** The text shown on the enemy, which /text searches for: one letter, or the word of a boss. */
	setLabel(text: string): void {
		this.label = text;
		this.body.setText(text);
	}

	/** The cells it covers. A boss covers one for each letter it has left. */
	get cells(): { row: number; col: number; length: number } {
		const length = this.isBoss ? Math.max(1, this.label!.length) : 1;
		return {
			row: Math.floor(this.y / this.fontHeight),
			col: Math.floor((this.x - this.gutterWidth) / this.fontWidth) - Math.floor(length / 2),
			length
		};
	}

	takeDamage(amount: number): boolean {
		if (this.isDead) return true;
		this.hp = Math.max(0, this.hp - amount);

		// A flash that is still running would become the state this one returns to
		this.scene.tweens.killTweensOf(this.body);
		this.body.setAlpha(1);
		if (this.hp > 0) this.scene.tweens.add({ targets: this.body, alpha: this.isBoss ? 0.6 : 0.2, duration: 50, yoyo: true });

		if (this.hp <= 0) {
			this.isDead = true;
			this.burst();
			this.body.destroy();
		} else if (this.isBoss) {
			const { col } = this.cells;
			this.setLabel(this.word.slice(0, Math.ceil(this.hp / this.maxHp * this.word.length)));
			// Letters go from the end; the first one stays where the player is hitting it
			this.x += (col - this.cells.col) * this.fontWidth;
		}
		return this.isDead;
	}

	update(delta: number): void {
		if (this.isDead) return;
		const dt = delta / 1000;
		const dx = this.targetX - this.x;
		const dy = this.targetY - this.y;
		const dist = Math.hypot(dx, dy);

		if (dist > 15 && !this.frozen) {
			this.x += (dx / dist) * this.speed * dt;
			this.y += (dy / dist) * this.speed * dt;
		}

		if (this.attackCooldown > 0) this.attackCooldown -= delta;

		// Target grid position
		const { row, col } = this.cells;
		const targetGX = this.gutterWidth + col * this.fontWidth;
		const targetGY = row * this.fontHeight + this.fontHeight / 2;

		// Fast interpolation for "buggy" look
		const lerpFactor = 1 - Math.pow(0.00000001, dt);
		this.body.x += (targetGX - this.body.x) * lerpFactor;
		this.body.y += (targetGY - this.body.y) * lerpFactor;
	}

	/** Breaks into small squares that fly apart. */
	private burst(): void {
		const count = this.isBoss ? 24 : 5;
		for (let i = 0; i < count; i++) {
			const angle = Math.random() * Math.PI * 2;
			const distance = (this.isBoss ? 90 : 36) * (0.5 + Math.random() / 2);
			const piece = this.scene.add.rectangle(this.x, this.y, 4, 4, this.color).setDepth(20);
			this.scene.tweens.add({
				targets: piece, x: this.x + Math.cos(angle) * distance, y: this.y + Math.sin(angle) * distance,
				alpha: 0, duration: 350, ease: 'Quad.easeOut', onComplete: () => piece.destroy()
			});
		}
	}

	destroy(): void {
		if (!this.isDead) this.body.destroy();
	}
}
