import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

export default defineConfig({
    // itch.io serves the game from a folder, not from the top of a site
    base: './',
    plugins: [react()],
    server: {
        port: 8080
    }
});
