import { Scene } from 'phaser';
import { Enemy } from '../entities/Enemy';
import { Projectile } from '../entities/Projectile';
import { GameState } from '../GameState';
import { playSound } from '../sound';
import { TowerSystem } from './TowerSystem';

const MELEE_RANGE = 36;
const PATH_MOTIONS = ['%', '*', '#'];

interface Cell { row: number; col: number }

function isNearPath(cell: Cell, from: Cell, to: Cell): boolean {
    const rows = to.row - from.row;
    const cols = to.col - from.col;
    const share = ((cell.row - from.row) * rows + (cell.col - from.col) * cols) / (rows ** 2 + cols ** 2);
    const nearest = Math.min(1, Math.max(0, share));
    return Math.hypot(from.row + rows * nearest - cell.row, from.col + cols * nearest - cell.col) <= 1;
}

export class CombatSystem {
    private readonly scene: Scene;
    private readonly gameState: GameState;
    private readonly towerSystem: TowerSystem;
    private projectiles: Projectile[] = [];
    private currentEnemies: Enemy[] = [];

    constructor(scene: Scene, gameState: GameState, towerSystem: TowerSystem) {
        this.scene = scene;
        this.gameState = gameState;
        this.towerSystem = towerSystem;

        const ts = this.towerSystem as any;
        const vim = ts.vim;
        if (vim) {
            vim.onAction = (action: string, start: any, end: any) => this.handleVimAction(action, start, end);
            vim.onMotion = (type: string, from: any, to: any) => this.handleVimMotion(type, from, to);
            vim.onSearch = (query: string) => this.handleVimSearch(query);
        }
    }

    update(delta: number, enemies: Enemy[]): void {
        this.currentEnemies = enemies;
        const towers = this.towerSystem.activeTowers;
        const ts = this.towerSystem as any;
        const vim = ts.vim;

        if (vim?.lines) {
            for (const e of enemies) {
                if (e.isDead) continue;
                const row = Math.floor(e.y / ts.fontHeight);
                if (row >= 0 && row < vim.lines.length) {
                const rMin = Math.max(0, Math.floor((e.y - 5) / ts.fontHeight));
                const rMax = Math.min(vim.lines.length - 1, Math.floor((e.y + 5) / ts.fontHeight));
                const cMin = Math.max(0, Math.floor((e.x - 5 - ts.gutterWidth) / ts.fontWidth));
                const cMax = Math.floor((e.x + 5 - ts.gutterWidth) / ts.fontWidth);

                let hit = false;
                for (let r = rMin; r <= rMax; r++) {
                    const curLine = vim.lines[r];
                    if (!curLine) continue;
                    const maxC = Math.min(curLine.length - 1, cMax);
                    for (let c = cMin; c <= maxC; c++) {
                        if (curLine[c] === ' ') continue;
                        if (this.towerSystem.isPartOfTower(c, r)) continue;
                        if (vim.isBackground(r, c)) continue;

                        vim.lines[r] = curLine.substring(0, c) + ' ' + curLine.substring(c + 1);
                        vim.onRenderRow?.(r);
                        if (e.takeDamage(1)) this.gameState.addKill('player');
                        hit = true;
                        break;
                    }
                    if (hit) break;
                }

                }
            }
        }

        for (const tower of towers) {
            if (!tower.canFire() || tower.type.damage <= 0) continue;

            if (tower.type.isAoe) {
                let fired = false;
                for (const e of enemies) {
                    if (e.isDead) continue;
                    if (Math.hypot(e.x - tower.worldX, e.y - tower.worldY) <= tower.type.range) {
                        if (e.takeDamage(tower.type.damage)) this.gameState.addKill('tower');
                        fired = true;
                    }
                }
                if (fired) {
                    tower.resetFireCooldown();
                    playSound('shot', -12);
                    const circle = this.scene.add.circle(tower.worldX, tower.worldY, tower.type.range).setStrokeStyle(2, tower.type.color, 0.5).setDepth(15);
                    this.scene.tweens.add({ targets: circle, alpha: 0, duration: 300, onComplete: () => circle.destroy() });
                }
                continue;
            }

            let nearest: Enemy | null = null;
            let nearestDist = Infinity;
            for (const e of enemies) {
                if (e.isDead) continue;
                const d = Math.hypot(e.x - tower.worldX, e.y - tower.worldY);
                if (d <= tower.type.range && d < nearestDist) { nearestDist = d; nearest = e; }
            }
            if (nearest) {
                tower.resetFireCooldown();
                playSound('shot', tower.type.explosionRadius ? -12 : 0);
                const dx = nearest.targetX - nearest.x;
                const dy = nearest.targetY - nearest.y;
                const distToTarget = Math.hypot(dx, dy);
                let px = nearest.x, py = nearest.y;
                if (distToTarget > 0) {
                    const t = nearestDist / tower.type.projectileSpeed;
                    px += (dx / distToTarget) * nearest.speed * t;
                    py += (dy / distToTarget) * nearest.speed * t;
                }
                this.projectiles.push(new Projectile(
                    this.scene, 
                    tower.worldX, 
                    tower.worldY, 
                    px, 
                    py, 
                    tower.type.projectileSpeed, 
                    tower.type.damage, 
                    tower.type.range,
                    () => this.gameState.addKill('tower'),
                    tower.type.explosionRadius
                ));
            }
        }

        for (let i = this.projectiles.length - 1; i >= 0; i--) {
            this.projectiles[i].update(delta, enemies);
            if (this.projectiles[i].isDead) this.projectiles.splice(i, 1);
        }

        for (const e of enemies) {
            if (e.isDead) continue;
            for (const tower of towers) {
                if (tower.isDead) continue;
                if (Math.hypot(e.x - tower.worldX, e.y - tower.worldY) <= MELEE_RANGE) {
                    this.towerSystem.towerTakeDamage(tower, e.attackDamage);
                    if (!tower.isDead) playSound('towerHit');
                    
                    if (e.takeDamage(e.hp + 1)) this.gameState.addKill('crash');
                    
                    break;
                }
            }
        }
    }

    private flashCells(from: { row: number; col: number }, to: { row: number; col: number }, color: number): void {
        const ts = this.towerSystem as any;
        const cells = this.scene.add.rectangle(
            ts.gutterWidth + Math.min(from.col, to.col) * ts.fontWidth,
            Math.min(from.row, to.row) * ts.fontHeight,
            (Math.abs(to.col - from.col) + 1) * ts.fontWidth,
            (Math.abs(to.row - from.row) + 1) * ts.fontHeight,
            color, 0.35
        ).setOrigin(0, 0).setDepth(9);
        this.scene.tweens.add({ targets: cells, alpha: 0, duration: 300, onComplete: () => cells.destroy() });
    }

    private handleVimAction(action: string, start: { row: number; col: number }, end: { row: number; col: number }): void {
        if (action !== 'delete' && action !== 'change') return;

        this.flashCells(start, end, 0xb32d2d);

        for (const e of this.currentEnemies) {
            if (e.isDead) continue;
            const { row, col, length } = e.cells;

            if (row >= start.row && row <= end.row && col + length > start.col && col <= end.col) {
                if (e.takeDamage(10)) this.gameState.addKill('player');
            }
        }
    }

    private handleVimMotion(type: string, from: Cell, to: Cell): void {
        const isParagraph = type === '}' || type === '{';
        const isPath = PATH_MOTIONS.includes(type) && from.row !== to.row;
        if (from.row !== to.row && !isParagraph && !isPath) return;

        const ts = this.towerSystem as any;
        const view = ts.vim.getViewport?.();
        const start = { row: Math.min(from.row, to.row), col: isParagraph && view ? view.startCol : Math.min(from.col, to.col) };
        const end = { row: Math.max(from.row, to.row), col: isParagraph && view ? view.endCol - 1 : Math.max(from.col, to.col) };
        if (isPath) this.flashPath(from, to);
        else this.flashCells(start, end, 0xffffff);

        for (const e of this.currentEnemies) {
            if (e.isDead) continue;
            const { row, col, length } = e.cells;
            const isHit = isPath
                ? Array.from({ length }, (_, i) => col + i).some(c => isNearPath({ row, col: c }, from, to))
                : row >= start.row && row <= end.row && col + length > start.col && col <= end.col;
            if (isHit && e.takeDamage(1)) this.gameState.addKill('player');
        }
    }

    private flashPath(from: Cell, to: Cell): void {
        const { gutterWidth, fontWidth, fontHeight } = this.towerSystem as any;
        const x = (col: number) => gutterWidth + (col + 0.5) * fontWidth;
        const y = (row: number) => (row + 0.5) * fontHeight;
        const path = this.scene.add.line(0, 0, x(from.col), y(from.row), x(to.col), y(to.row), 0xffffff, 0.35)
            .setOrigin(0, 0).setLineWidth(fontHeight / 2).setDepth(9);
        this.scene.tweens.add({ targets: path, alpha: 0, duration: 300, onComplete: () => path.destroy() });
    }

    private handleVimSearch(query: string): void {
        if (!query) return;
        const ts = this.towerSystem as any;
        const vim = ts.vim;

        const targets = this.currentEnemies.filter(e => !e.isDead && e.label);
        const e = targets.find(enemy => enemy.label === query) ?? targets.find(enemy => enemy.label!.includes(query));
        if (!e) return;

        const { row, col } = e.cells;
        this.flashCells({ row, col }, { row, col: col + e.cells.length - 1 }, 0xe6b800);

        vim.cursorCol = Math.max(0, col);
        vim.cursorRow = Math.max(0, row);
        vim.triggerCursorMoved();

        if (e.takeDamage(10)) this.gameState.addKill('player');

        const cam = this.scene.cameras.main;
        cam.shake(100, 0.005 / cam.zoom ** 2);
    }

    destroy(): void {
        for (const p of this.projectiles) p.destroy();
        this.projectiles = [];
    }
}
