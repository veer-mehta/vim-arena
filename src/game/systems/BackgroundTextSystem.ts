import { VimEngine } from '../vim/VimEngine';

// Programming / terminal themed words that give meaningful w/e/b targets
const WORDS = [
    'function', 'return', 'const', 'let', 'type', 'class', 'import', 'export',
    'interface', 'array', 'string', 'number', 'boolean', 'object', 'async',
    'await', 'promise', 'error', 'debug', 'stack', 'loop', 'while', 'break',
    'switch', 'default', 'filter', 'reduce', 'map', 'find', 'sort', 'slice',
    'parse', 'format', 'render', 'update', 'delete', 'insert', 'search',
    'replace', 'buffer', 'cursor', 'motion', 'normal', 'visual', 'insert',
    'yank', 'paste', 'macro', 'register', 'pattern', 'regex', 'match',
    'token', 'syntax', 'scope', 'block', 'inline', 'offset', 'index',
    'value', 'target', 'source', 'result', 'output', 'input', 'config',
    'system', 'engine', 'plugin', 'module', 'widget', 'signal', 'event',
    'queue', 'cache', 'flush', 'drain', 'spawn', 'merge', 'diff', 'patch',
    'clone', 'proxy', 'guard', 'route', 'state', 'store', 'action', 'slice',
    'arena', 'tower', 'enemy', 'spawn', 'range', 'damage', 'combat', 'kill',
];

function pick<T>(arr: T[]): T {
    return arr[Math.floor(Math.random() * arr.length)];
}

export class BackgroundTextSystem {
    private readonly vim: VimEngine;
    public isCellProtected?: (col: number, row: number) => boolean;
    private generatedCols: Map<number, number> = new Map();

    constructor(vim: VimEngine) {
        this.vim = vim;
    }

    /** Adds whole words until `endCol` is reached; the last one may run past it. */
    private generateSegment(row: number, startCol: number, endCol: number): void {
        let text = '';
        while (startCol + text.length < endCol) {
            if (startCol + text.length > 0) text += ' ';
            text += pick(WORDS);
        }

        let existingLine = this.vim.lines[row] || '';
        existingLine = existingLine.padEnd(startCol + text.length, ' ');

        let newLine = existingLine.slice(0, startCol);
        for (let c = 0; c < text.length; c++) {
            const globalCol = startCol + c;
            const protectedCell = this.isCellProtected && this.isCellProtected(globalCol, row);
            
            if (existingLine[globalCol] !== ' ' || protectedCell) {
                newLine += existingLine[globalCol] || ' ';
            } else {
                newLine += text[c];
                if (text[c] !== ' ') {
                    this.vim.buffer.setBackground(row, globalCol, true);
                }
            }
        }

        if (existingLine.length > startCol + text.length) {
            newLine += existingLine.slice(startCol + text.length);
        }

        this.vim.lines[row] = newLine;
        this.generatedCols.set(row, startCol + text.length);
    }

    /** Fills the rows with random words, leaving cells alone that already hold text or a tower. */
    ensureVisiblePopulated(startRow: number, endRow: number, targetCols: number): void {
        while (this.vim.lines.length <= endRow) {
            this.vim.lines.push('');
        }
        for (let row = startRow; row <= endRow; row++) {
            const currentMax = this.generatedCols.get(row) || 0;
            if (currentMax < targetCols) {
                this.generateSegment(row, currentMax, targetCols);
            }
        }
    }
}
