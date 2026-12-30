import { Scene } from 'phaser';
import { Tower } from '../entities/Tower';
import { TowerType, TOWER_TYPES, isPatternAt } from '../entities/TowerTypes';
import { VimEngine } from '../vim/VimEngine';
import { cellKey } from '../vim/TextBuffer';
import { playSound } from '../sound';
import { ClipboardSystem } from './ClipboardSystem';
import { GameState } from '../GameState';

const INITIAL_TOWERS: Array<{ row: number; type: string }> = [
    { row: 5,  type: 'sniper' },
    { row: 15, type: 'pulse'  },
    { row: 25, type: 'rapid'  },
];

export class TowerSystem {
    private readonly scene: Scene;
    private readonly vim: VimEngine;
    private readonly gameState: GameState;
    private readonly gutterWidth: number;
    private readonly fontWidth: number;
    private readonly fontHeight: number;
    private readonly clipboardSystem: ClipboardSystem;
    private readonly centerCol: number;

    private towers: Map<string, Tower> = new Map();
    private occupiedTowerCells: Set<number> = new Set();

    public onTowerCreated?: (name: string, col: number, row: number) => void;
    public onTowerDestroyed?: (col: number, row: number, name?: string) => void;
    public onTowerDeletedByEdit?: (name: string, col: number, row: number) => void;
    public onPasteFailed?: () => void;

    constructor(scene: Scene, vim: VimEngine, gutterWidth: number, fontWidth: number, fontHeight: number, gameState: GameState, centerCol: number = 35, initialTowers = INITIAL_TOWERS) {
        this.scene = scene;
        this.vim = vim;
        this.gameState = gameState;
        this.gutterWidth = gutterWidth;
        this.fontWidth = fontWidth;
        this.fontHeight = fontHeight;
        this.centerCol = centerCol;
        this.clipboardSystem = new ClipboardSystem(gameState);
        this.vim.onPaste = (row, col, reg) => this.handlePaste(row, col, reg);
        this.vim.onYank = (pattern, reg, isCut) => this.clipboardSystem.yankPattern(pattern, reg, isCut);
        this.placeInitialTowers(initialTowers);
    }

    private writePatternToBuffer(startCol: number, startRow: number, pattern: string[]): void {
        startCol = Math.max(0, Math.floor(startCol));
        startRow = Math.max(0, Math.floor(startRow));
        for (let i = 0; i < pattern.length; i++) {
            const lineIndex = startRow + i;
            while (this.vim.lines.length <= lineIndex) this.vim.lines.push('');
            
            let line = this.vim.lines[lineIndex] || '';
            const pLine = pattern[i] || '';
            const minLengthNeeded = startCol + pLine.length;
            if (line.length < minLengthNeeded) {
                line = line.padEnd(minLengthNeeded, ' ');
            }
            
            const before = line.substring(0, startCol);
            const after = line.substring(startCol + pLine.length);
            this.vim.lines[lineIndex] = before + pLine + after;
            
            for (let c = 0; c < pLine.length; c++) {
                this.vim.buffer.setBackground(lineIndex, startCol + c, false);
            }
        }
    }

    private placeInitialTowers(initialTowers: typeof INITIAL_TOWERS): void {
        for (const { row, type } of initialTowers) {
            const towerType = TOWER_TYPES[type];
            if (!towerType) continue;
            while (this.vim.lines.length <= row) this.vim.lines.push('');
            this.writePatternToBuffer(this.centerCol, row, towerType.pattern);
        }
        this.scanAll();
        this.gameState.setTowerCount(this.countShootingTowers());
    }

    private handlePaste(row: number, col: number, register: string): void {
        const entry = this.clipboardSystem.useEntry(register);
        if (!entry) {
            this.onPasteFailed?.();
            return;
        }

        const { towerType } = entry;
        col = Math.max(0, Math.floor(col));
        row = Math.max(0, Math.floor(row));

        this.writePatternToBuffer(col, row, towerType.pattern);

        // Finds the new tower; pasted text that is no tower stays plain text, as if it had been typed
        this.vim.onRenderAll?.();
        this.scanAll();
    }

    get clipboard(): ClipboardSystem { return this.clipboardSystem; }

    get activeTowers(): Tower[] {
        return Array.from(this.towers.values()).filter(t => !t.isDead);
    }

    /** Returns true if the buffer cell (col, row) is part of any live tower's pattern. */
    public isPartOfTower(col: number, row: number): boolean {
        return this.occupiedTowerCells.has(cellKey(row, col));
    }

    private registerTowerCells(startCol: number, startRow: number, pattern: string[]): void {
        for (let r = 0; r < pattern.length; r++) {
            for (let c = 0; c < pattern[r].length; c++) {
                this.occupiedTowerCells.add(cellKey(startRow + r, startCol + c));
            }
        }
    }

    /** Call after removing a tower. Towers can overlap, so its cells may still belong to another one. */
    private rebuildTowerCells(): void {
        this.occupiedTowerCells.clear();
        for (const tower of this.towers.values()) this.registerTowerCells(tower.col, tower.row, tower.type.pattern);
    }

    private countShootingTowers(): number {
        return Array.from(this.towers.values()).filter(t => !t.isDead && t.type.damage > 0).length;
    }

    scanRow(row: number): void {
        const lines = this.vim.lines;
        const shootingBefore = this.countShootingTowers();

        // Remove towers whose pattern no longer matches the buffer
        for (const [key, tower] of this.towers) {
            const patternLine = tower.type.pattern[row - tower.row];
            if (patternLine === undefined) continue;
            if ((lines[row] || '').slice(tower.col, tower.col + patternLine.length) === patternLine) continue;
            this.towers.delete(key);
            this.rebuildTowerCells();
            tower.destroy();
            this.onTowerDeletedByEdit?.(tower.type.name, tower.col, tower.row);
        }

        // Find new towers this row is part of
        for (const type of Object.values(TOWER_TYPES)) {
            type.pattern.forEach((patternLine, r) => {
                const top = row - r;
                const line = lines[row] || '';
                for (let col = line.indexOf(patternLine); col !== -1; col = line.indexOf(patternLine, col + 1)) {
                    if (!this.towers.has(`${col},${top}`) && this.isBuiltAt(col, top, type.pattern)) this.addTower(col, top, type);
                }
            });
        }

        const shootingAfter = this.countShootingTowers();
        if (shootingBefore !== shootingAfter) this.gameState.setTowerCount(shootingAfter);
    }

    /** Background words can look like part of a tower, so its characters must come from the player. */
    private isBuiltAt(col: number, row: number, pattern: string[]): boolean {
        return isPatternAt(this.vim.lines, row, col, pattern) && pattern.every((patternLine, r) =>
            [...patternLine].every((char, c) => char === ' ' || !this.vim.isBackground(row + r, col + c))
        );
    }

    private addTower(col: number, row: number, type: TowerType): void {
        const width = Math.max(...type.pattern.map(line => line.length)) * this.fontWidth;
        const height = type.pattern.length * this.fontHeight;
        const x = this.gutterWidth + col * this.fontWidth + width / 2;
        const y = row * this.fontHeight + height / 2;
        this.registerTowerCells(col, row, type.pattern);
        this.towers.set(`${col},${row}`, new Tower(
            this.scene, col, row, x, y, type, width, height, this.gutterWidth, this.fontWidth, this.fontHeight, col, row
        ));
        this.onTowerCreated?.(type.name, col, row);
    }

    scanAll(): void {
        for (let r = 0; r < this.vim.lines.length; r++) this.scanRow(r);
    }

    towerTakeDamage(tower: Tower, amount: number): void {
        if (!tower.takeDamage(amount)) return;
        playSound('towerLost');

        // Before the text changes, or the scan would take this for a tower the player deleted
        this.towers.delete(`${tower.col},${tower.row}`);
        this.rebuildTowerCells();

        // The ruins become background text, except for letters another tower also uses
        tower.type.pattern.forEach((line, r) => {
            const row = tower.row + r;
            for (let c = 0; c < line.length; c++) {
                if (line[c] !== ' ' && !this.isPartOfTower(tower.col + c, row)) this.vim.buffer.setBackground(row, tower.col + c, true);
            }
            this.vim.onRenderRow?.(row);
        });

        tower.destroy();
        this.onTowerDestroyed?.(tower.col, tower.row, tower.type.name);
        this.gameState.setTowerCount(this.countShootingTowers());
    }

    update(delta: number): void {
        for (const t of this.towers.values()) t.tickCooldown(delta);
    }

    destroy(): void {
        for (const t of this.towers.values()) t.destroy();
        this.towers.clear();
    }
}
