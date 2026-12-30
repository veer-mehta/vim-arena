import { WORDS } from './words';

export interface FileType {
	keys: string;
	jump: string;
	hint: string;
	write: (row: number, isStart: boolean) => string;
}

const EMPTY_MD_ROWS = [3, 8, 11, 16];
const MD_CYCLE = 17;
const MD_PREFIX: Record<number, string> = { 0: '# ', 9: '# ', 12: '- ', 13: '- ', 14: '- ', 15: '- ' };
const JS_INDENT = [0, 2, 2, 4, 2];
const PY_BLOCK_ROWS = 6;
const PY_NAMES = 4;
const PY_STRIDE = 37;
const PY_REPEAT_SHARE = 0.2;
const pyOffset = Math.floor(Math.random() * WORDS.length);

function pick<T>(items: T[]): T {
	return items[Math.floor(Math.random() * items.length)];
}

const word = () => pick(WORDS);

const JS_STATEMENTS = [
	() => `${word()}(${word()}, ${word()});`,
	() => `${word()}[${word()}] = ${word()};`,
	() => `if (${word()}) { ${word()}(); }`
];

function writePython(row: number, isStart: boolean): string {
	const block = Math.floor(row / PY_BLOCK_ROWS);
	const names = Array.from({ length: PY_NAMES }, (_, i) => WORDS[(pyOffset + (block * PY_NAMES + i) * PY_STRIDE) % WORDS.length]);
	const [a, b, c, d] = names;
	const other = Math.random() < PY_REPEAT_SHARE ? pick(names) : word();
	const [start, next] = [
		[`def ${a}(${b}, ${c}`, `, ${other}`],
		[`    ${d} = ${b}`, ` + ${other}`],
		[`    if ${c}`, ` and ${other}`],
		[`        ${b} = [${d}`, `, ${other}`],
		[`    return ${b}`, ` - ${other}`],
		[' ', ' ']
	][row % PY_BLOCK_ROWS];
	return isStart ? start : next;
}

export const FILE_TYPES = {
	txt: {
		keys: 'w b', jump: 'Next word', hint: 'w and b jump between words',
		write: (_row, isStart) => (isStart ? word() : ` ${word()}`)
	},
	csv: {
		keys: 'f, ;', jump: 'Next comma', hint: 'f, then ; jumps to commas',
		write: (_row, isStart) => (isStart ? word() : `,${word()}`)
	},
	md: {
		keys: '} {', jump: 'Paragraph', hint: '} and { jump paragraphs',
		write: (row, isStart) => {
			const line = row % MD_CYCLE;
			if (EMPTY_MD_ROWS.includes(line)) return ' ';
			return isStart ? `${MD_PREFIX[line] ?? ''}${word()}` : ` ${word()}`;
		}
	},
	js: {
		keys: '%', jump: 'Bracket', hint: '% jumps between brackets',
		write: (row, isStart) => `${' '.repeat(isStart ? JS_INDENT[row % JS_INDENT.length] : 1)}${pick(JS_STATEMENTS)()}`
	},
	py: {
		keys: '* #', jump: 'Same word', hint: '* jumps to the same word',
		write: writePython
	}
} satisfies Record<string, FileType>;

export type FileTypeName = keyof typeof FILE_TYPES;

export const FILE_TYPE_NAMES = Object.keys(FILE_TYPES) as FileTypeName[];

export function isFileType(name: string | undefined): name is FileTypeName {
	return (FILE_TYPE_NAMES as Array<string | undefined>).includes(name);
}
