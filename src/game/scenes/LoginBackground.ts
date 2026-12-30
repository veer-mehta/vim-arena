import { Scene } from 'phaser';
import { VimEngine } from '../vim/VimEngine';
import { BackgroundTextSystem } from '../systems/BackgroundTextSystem';
import { Enemy } from '../entities/Enemy';
import { addGridText, matchScreenResolution, measureCell, viewSize } from '../text';
import { THEMES } from '../../context/ThemeContext';

const TEXT_COLOR = '#181b21';

export class LoginBackground extends Scene {
    private engine!: VimEngine;
    private backgroundSystem!: BackgroundTextSystem;
    private cell!: { width: number; height: number };
    private enemies: Enemy[] = [];
    private spawnTimer: number = 0;
    private rowTexts: Phaser.GameObjects.Text[] = [];

    constructor() {
        super('LoginBackground');
    }

    create() {
        matchScreenResolution(this);
        this.cameras.main.setBackgroundColor(THEMES.minimal.bg);
        this.cell = measureCell(this);
        this.engine = new VimEngine();
        this.backgroundSystem = new BackgroundTextSystem(this.engine);

        const drawText = () => this.renderText();
        drawText();
        this.scale.on('resize', drawText);
        this.events.once('shutdown', () => this.scale.off('resize', drawText));
    }

    update(_time: number, delta: number) {
        const view = viewSize(this.cameras.main);

        // Spawn enemies
        this.spawnTimer -= delta;
        if (this.spawnTimer <= 0) {
            this.spawnTimer = 800 + Math.random() * 1000;
            this.spawnEnemy();
        }

        // Update enemies
        for (let i = this.enemies.length - 1; i >= 0; i--) {
            const e = this.enemies[i];
            e.update(delta);
            
            // Remove if off-screen
            if (
                e.x < -100 || e.x > view.width + 100 ||
                e.y < -100 || e.y > view.height + 100
            ) {
                e.destroy();
                this.enemies.splice(i, 1);
            }
        }
    }

    private spawnEnemy() {
        const view = viewSize(this.cameras.main);
        const margin = 40;
        const exit = 120; // past the edge where update() removes them
        
        let x = 0, y = 0, tx = 0, ty = 0;
        
        // Spawn edge
        const edge = Math.floor(Math.random() * 4);
        if (edge === 0) { // left -> right
            x = -margin; y = Math.random() * view.height;
            tx = view.width + exit; ty = y + (Math.random() - 0.5) * 200;
        } else if (edge === 1) { // right -> left
            x = view.width + margin; y = Math.random() * view.height;
            tx = -exit; ty = y + (Math.random() - 0.5) * 200;
        } else if (edge === 2) { // top -> bottom
            x = Math.random() * view.width; y = -margin;
            tx = x + (Math.random() - 0.5) * 200; ty = view.height + exit;
        } else { // bottom -> top
            x = Math.random() * view.width; y = view.height + margin;
            tx = x + (Math.random() - 0.5) * 200; ty = -exit;
        }

        const speed = 100 + Math.random() * 150;
        const hp = 1;
        const color = 0xbf616a;

        const enemy = new Enemy(this, x, y, speed, hp, color, this.cell.width, this.cell.height, 0);
        enemy.setTarget(tx, ty);
        this.enemies.push(enemy);
    }

    private renderText(): void {
        const { width, height } = viewSize(this.cameras.main);
        const rows = Math.ceil(height / this.cell.height);
        const cols = Math.ceil(width / this.cell.width);
        this.backgroundSystem.ensureVisiblePopulated(0, rows - 1, cols);

        for (let row = 0; row < rows; row++) {
            const line = this.engine.lines[row].slice(0, cols);
            const text = this.rowTexts[row];
            if (text) text.setText(line);
            else this.rowTexts.push(addGridText(this, 0, row * this.cell.height, line, TEXT_COLOR, this.cell.height));
        }
    }
}
