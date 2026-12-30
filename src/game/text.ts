import type { Cameras, GameObjects, Scene } from 'phaser';

// Every letter is a square of 8 by 8 dots, which gives the game its square grid
const FONT = '"Press Start 2P", monospace';
const FONT_DOTS = 8;
const CELL_SIZE = 16;

/** Call before starting a game: Phaser draws text once and does not notice a font that arrives later. */
export async function loadFonts(): Promise<void> {
	try {
		await document.fonts.load(`${CELL_SIZE}px ${FONT}`);
	} catch (e) {
		console.error('Failed to load the game font, using a fallback', e);
	}
}

/** The nearest size at which each dot of the font covers whole screen pixels; in between, letters look ragged. */
function toSharpSize(size: number, round: (dots: number) => number): number {
	const pixelsPerDot = Math.max(1, round(size * globalThis.devicePixelRatio / FONT_DOTS));
	return pixelsPerDot * FONT_DOTS / globalThis.devicePixelRatio;
}

/** Text outside the grid. It is never larger than asked for, so it always fits its place. */
export function textStyle(size: number, color: string) {
	// The small extra keeps a size that is already sharp, whatever the rounding error
	return makeStyle(toSharpSize(size, dots => Math.floor(dots + 0.001)), color);
}

function makeStyle(size: number, color: string) {
	return { fontFamily: FONT, fontSize: `${size}px`, color, resolution: globalThis.devicePixelRatio };
}

/** Width and height of a grid cell. They differ only if the fallback font is used. */
export function measureCell(scene: Scene): { width: number; height: number } {
	const height = toSharpSize(CELL_SIZE, Math.round);
	const sample = scene.add.text(0, 0, 'X'.repeat(50), makeStyle(height, '#ffffff'));
	const width = sample.width / 50;
	sample.destroy();
	return { width, height };
}

/** Text whose letters each fill one grid cell. */
export function addGridText(scene: Scene, x: number, y: number, text: string, color: string, cellHeight: number): GameObjects.Text {
	return scene.add.text(x, y, text, makeStyle(cellHeight, color)).setOrigin(0, 0);
}

/** Size of the view in layout pixels; the camera itself is measured in screen pixels. */
export function viewSize(cam: Cameras.Scene2D.Camera): { width: number; height: number } {
	return { width: cam.width / cam.zoom, height: cam.height / cam.zoom };
}

/** Lets a scene work in layout pixels while every screen pixel is used, also at 125% or 200% display scaling. */
export function matchScreenResolution(scene: Scene): void {
	const cam = scene.cameras.main;
	cam.setOrigin(0, 0);
	// Phaser aligns to whole pixels only when the zoom is a whole number, and resets this every frame
	cam.on('prerender', () => { (cam as { renderRoundPixels: boolean }).renderRoundPixels = true; });

	// shortcut: after moving to a screen with other scaling, letters are slightly uneven until the next game
	const update = () => {
		if (cam.zoom === devicePixelRatio) return;
		cam.setZoom(devicePixelRatio);
		for (const child of scene.children.list) {
			if (child.type === 'Text') (child as GameObjects.Text).setResolution(devicePixelRatio);
		}
	};
	update();
	scene.scale.on('resize', update);
	scene.events.once('shutdown', () => scene.scale.off('resize', update));
}
