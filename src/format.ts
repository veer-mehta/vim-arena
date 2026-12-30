/** `count(1, 'kill')` is "1 kill", `count(2, 'kill')` is "2 kills". */
export function count(n: number, word: string): string {
    return `${n} ${word}${n === 1 ? '' : 's'}`;
}
