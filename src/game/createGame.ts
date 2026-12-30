import { AUTO, Game, Scale, Types } from 'phaser';

/** Starts a game that fills `parent` and draws one canvas pixel per screen pixel. */
export function createGame(parent: HTMLElement, scene: Types.Scenes.SceneType, mode?: string): Game {
	const getSize = () => ({
		width: Math.floor(parent.clientWidth * devicePixelRatio),
		height: Math.floor(parent.clientHeight * devicePixelRatio)
	});

	const game = new Game({
		type: AUTO,
		...getSize(),
		parent,
		backgroundColor: '#050505',
		input: { keyboard: false },
		scale: { mode: Scale.NONE, zoom: 1 / devicePixelRatio },
		render: { pixelArt: false, roundPixels: true, antialias: true },
		callbacks: {
			preBoot: game => {
				if (mode) game.registry.set('mode', mode);
			}
		},
		scene: [scene]
	});

	// Phaser's own resize mode ignores display scaling, which makes text blurry
	const fit = () => {
		const { width, height } = getSize();
		const zoom = 1 / devicePixelRatio;
		if (width === 0 || height === 0) return;
		if (width === game.scale.width && height === game.scale.height && zoom === game.scale.zoom) return;
		game.scale.resize(width, height);
		game.scale.setZoom(zoom);
	};
	const observer = new ResizeObserver(fit);
	observer.observe(parent);
	// Moving to a screen with other scaling can leave the size in layout pixels unchanged
	window.addEventListener('resize', fit);
	game.events.once('destroy', () => {
		observer.disconnect();
		window.removeEventListener('resize', fit);
	});
	return game;
}
