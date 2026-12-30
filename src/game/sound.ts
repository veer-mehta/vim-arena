type Note = [from: number, to: number, ms: number];

// Pitch of each note at its start and end, and its length. Made in code, so there is nothing to download.
const SOUNDS = {
	shot: { shape: 'square', volume: 0.012, notes: [[880, 440, 40]] },
	kill: { shape: 'square', volume: 0.04, notes: [[330, 110, 90]] },
	strike: { shape: 'square', volume: 0.05, notes: [[440, 660, 70]] },
	towerHit: { shape: 'sawtooth', volume: 0.07, notes: [[140, 60, 160]] },
	towerLost: { shape: 'sawtooth', volume: 0.09, notes: [[220, 40, 450]] },
	build: { shape: 'square', volume: 0.04, notes: [[262, 262, 60], [392, 392, 60], [523, 523, 90]] },
	gold: { shape: 'square', volume: 0.05, notes: [[784, 784, 60], [988, 988, 60], [1319, 1319, 140]] },
	wave: { shape: 'triangle', volume: 0.12, notes: [[262, 262, 110], [330, 330, 110], [392, 392, 200]] },
	boss: { shape: 'sawtooth', volume: 0.08, notes: [[110, 104, 260], [98, 92, 260], [82, 65, 520]] },
	cleared: { shape: 'triangle', volume: 0.12, notes: [[392, 392, 90], [523, 523, 90], [659, 659, 90], [784, 784, 220]] },
	denied: { shape: 'square', volume: 0.04, notes: [[150, 140, 120]] },
	ultimate: { shape: 'sawtooth', volume: 0.1, notes: [[80, 1200, 180], [1200, 40, 500]] },
	gameOver: { shape: 'triangle', volume: 0.14, notes: [[392, 392, 180], [330, 330, 180], [262, 262, 180], [196, 98, 700]] },
	march: { shape: 'triangle', volume: 0.09, notes: [[110, 100, 90]] }
} satisfies Record<string, { shape: OscillatorType; volume: number; notes: Note[] }>;

export type SoundName = keyof typeof SOUNDS;

const MUTED_KEY = 'vim_arena_muted';
// Many enemies can die in one frame, which would only add up to noise
const MIN_GAP_MS = 45;

let context: AudioContext | null = null;
let isMuted: boolean | null = null;
let isPaused = false;
const lastPlayed = new Map<SoundName, number>();

function getMuted(): boolean {
	if (isMuted === null) {
		try {
			isMuted = localStorage.getItem(MUTED_KEY) === '1';
		} catch (e) {
			console.error('Failed to read the sound setting', e);
			isMuted = false;
		}
	}
	return isMuted;
}

/** Returns true if the sound is now off. */
export function toggleMute(): boolean {
	isMuted = !getMuted();
	try {
		localStorage.setItem(MUTED_KEY, isMuted ? '1' : '0');
	} catch (e) {
		console.error('Failed to store the sound setting', e);
	}
	return isMuted;
}

/** For scenes that only decorate a page. */
export function setSoundPaused(paused: boolean): void {
	isPaused = paused;
}

/** `semitones` moves the pitch up or down. */
export function playSound(name: SoundName, semitones = 0): void {
	if (isPaused || typeof AudioContext === 'undefined' || getMuted()) return;
	context ??= new AudioContext();
	// Browsers allow sound only after the first key press or click; until then nothing is queued up
	if (context.state !== 'running') {
		context.resume().catch(e => console.error('Failed to start the sound', e));
		return;
	}

	const now = performance.now();
	if (now - (lastPlayed.get(name) ?? -Infinity) < MIN_GAP_MS) return;
	lastPlayed.set(name, now);

	const { shape, volume, notes } = SOUNDS[name];
	const pitch = 2 ** (semitones / 12);
	let start = context.currentTime;
	for (const [from, to, ms] of notes) {
		const end = start + ms / 1000;
		const oscillator = context.createOscillator();
		const gain = context.createGain();
		oscillator.type = shape;
		oscillator.frequency.setValueAtTime(from * pitch, start);
		oscillator.frequency.exponentialRampToValueAtTime(to * pitch, end);
		gain.gain.setValueAtTime(volume, start);
		gain.gain.exponentialRampToValueAtTime(0.0001, end);
		oscillator.connect(gain).connect(context.destination);
		oscillator.start(start);
		oscillator.stop(end);
		start = end;
	}
}
