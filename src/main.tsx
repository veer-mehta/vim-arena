import React from 'react';
import ReactDOM from 'react-dom/client';
import { HashRouter } from 'react-router-dom';
import App from './App';
import './index.css';

ReactDOM.createRoot(document.getElementById('root')!).render(
    <React.StrictMode>
        {/* itch.io serves the game from a folder, where only index.html can be opened */}
        <HashRouter>
            <App />
        </HashRouter>
    </React.StrictMode>
);
