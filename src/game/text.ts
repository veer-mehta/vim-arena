import type { Cameras, GameObjects, Scene } from 'phaser';

const FONT = '"Press Start 2P", monospace';
const FONT_DOTS = 8;
const CELL_SIZE = 16;

export async function loadFonts(): Promise<void> {
	try {
		await document.fonts.load(`${CELL_SIZE}px ${FONT}`);
	} catch (e) {
		console.error('Failed to load the game font, using a fallback', e);
	}
}

function toSharpSize(size: number, round: (dots: number) => number): number {
	const pixelsPerDot = Math.max(1, round(size * globalThis.devicePixelRatio / FONT_DOTS));
	return pixelsPerDot * FONT_DOTS / globalThis.devicePixelRatio;
}

export function textStyle(size: number, color: string) {
	return makeStyle(toSharpSize(size, dots => Math.floor(dots + 0.001)), color);
}

function makeStyle(size: number, color: string) {
	return { fontFamily: FONT, fontSize: `${size}px`, color, resolution: globalThis.devicePixelRatio };
}

export function measureCell(scene: Scene): { width: number; height: number } {
	const height = toSharpSize(CELL_SIZE, Math.round);
	const sample = scene.add.text(0, 0, 'X'.repeat(50), makeStyle(height, '#ffffff'));
	const width = sample.width / 50;
	sample.destroy();
	return { width, height };
}

export function addGridText(scene: Scene, x: number, y: number, text: string, color: string, cellHeight: number): GameObjects.Text {
	return scene.add.text(x, y, text, makeStyle(cellHeight, color)).setOrigin(0, 0);
}

export function viewSize(cam: Cameras.Scene2D.Camera): { width: number; height: number } {
	return { width: cam.width / cam.zoom, height: cam.height / cam.zoom };
}

export function matchScreenResolution(scene: Scene): void {
	const cam = scene.cameras.main;
	cam.setOrigin(0, 0);
	cam.on('prerender', () => { (cam as { renderRoundPixels: boolean }).renderRoundPixels = true; });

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
