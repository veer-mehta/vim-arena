import { FILE_TYPES, FileTypeName } from '../fileTypes';
import { VimEngine } from '../vim/VimEngine';

export class BackgroundTextSystem {
    public isCellProtected?: (col: number, row: number) => boolean;
    private generatedCols: Map<number, number> = new Map();

    constructor(private readonly vim: VimEngine, private readonly fileType: FileTypeName = 'txt') {}

    private generateSegment(row: number, startCol: number, endCol: number): void {
        let text = '';
        while (startCol + text.length < endCol) {
            text += FILE_TYPES[this.fileType].write(row, startCol + text.length === 0);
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
