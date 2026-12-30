import { CSSProperties, useEffect, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';
import { VimLayout } from '../components/VimLayout';
import { apiFetch } from '../api';
import { count } from '../format';
import { loadBestScore } from '../game/bestScore';
import './dashboard.css';
import './leaderboard.css';

interface ScoreEntry {
    _id: string;
    playerName: string;
    score: number;
    date: string;
    isMe: boolean;
}

const COMMANDS = [
    { command: ':play', text: 'Enter the arena', path: '/play' },
    { command: ':db', text: 'Go to the dashboard', path: '/dashboard' },
    { command: ':dashboard', text: 'Go to the dashboard', path: '/dashboard' },
    { command: ':tutorial', text: 'Learn it by playing', path: '/tutorial' },
    { command: ':q', text: 'Go to the dashboard', path: '/dashboard' },
    { command: ':q!', text: 'Log out', path: '/' }
];
const BUTTONS = COMMANDS.slice(0, 2);
/** Squares in the row of the best player. */
const BAR_LENGTH = 40;
const PLACES = ['1st', '2nd', '3rd'];

function timeAgo(date: string): string {
    const mins = Math.floor((Date.now() - new Date(date).getTime()) / 60000);
    if (mins < 2) return 'just now';
    if (mins < 60) return `${mins}m ago`;
    if (mins < 1440) return `${Math.floor(mins / 60)}h ago`;
    return `${Math.floor(mins / 1440)}d ago`;
}

/** What it takes to get above this score. */
function getGoal(entry: ScoreEntry, best: number): string {
    if (entry.isMe) return 'This is your score.';
    if (best > entry.score) return `You are ${count(best - entry.score, 'kill')} ahead of ${entry.playerName}.`;
    return `${count(entry.score - best + 1, best > 0 ? 'more kill' : 'kill')} to pass ${entry.playerName}.`;
}

function findPlayer(scores: ScoreEntry[], query: string): number {
    return query ? scores.findIndex(entry => entry.playerName.toLowerCase().includes(query.toLowerCase())) : -1;
}

function highlight(text: string, query: string) {
    const start = query ? text.toLowerCase().indexOf(query.toLowerCase()) : -1;
    if (start === -1) return text;
    const end = start + query.length;
    return <>{text.slice(0, start)}<mark>{text.slice(start, end)}</mark>{text.slice(end)}</>;
}

export default function LeaderboardPage() {
    const navigate = useNavigate();
    const { logout } = useAuth();
    const [scores, setScores] = useState<ScoreEntry[]>([]);
    const [status, setStatus] = useState<'loading' | 'loaded' | 'failed'>('loading');
    const [deviceBest] = useState(loadBestScore);
    const [selected, setSelected] = useState(0);
    const [commandBuffer, setCommandBuffer] = useState('');
    const listRef = useRef<HTMLOListElement>(null);

    const isSearch = commandBuffer.startsWith('/');
    const searchQuery = isSearch ? commandBuffer.slice(1) : '';

    const runCommand = (command: string) => {
        const path = COMMANDS.find(item => item.command === command)?.path;
        if (command === ':q!') logout();
        if (path) navigate(path, { replace: command === ':q!' });
    };

    const select = (index: number) => {
        const next = Math.min(scores.length - 1, Math.max(0, index));
        setSelected(next);
        listRef.current?.children[next]?.scrollIntoView({ block: 'center' });
    };

    const type = (text: string) => {
        setCommandBuffer(text);
        const found = text.startsWith('/') ? findPlayer(scores, text.slice(1)) : -1;
        if (found !== -1) select(found);
    };

    const handleKeyDown = (e: KeyboardEvent) => {
        if (e.key === 'Escape') {
            setCommandBuffer('');
        } else if (e.key === 'Enter') {
            if (commandBuffer.startsWith(':')) runCommand(commandBuffer.trim().toLowerCase());
            // A focused link or button already reacts to Enter by itself
            else if (!commandBuffer && !(e.target instanceof Element && e.target.closest('a, button'))) runCommand(':play');
            setCommandBuffer('');
        } else if (e.key === 'Backspace') {
            type(commandBuffer.slice(0, -1));
        } else if (e.ctrlKey || e.metaKey) {
            return;
        } else if (commandBuffer) {
            if (e.key.length === 1) type(commandBuffer + e.key);
        } else if (e.key === ':' || e.key === '/') {
            e.preventDefault(); // Firefox opens its own search on /
            setCommandBuffer(e.key);
        } else if (e.key === 'j' || e.key === 'ArrowDown') {
            e.preventDefault();
            select(selected + 1);
        } else if (e.key === 'k' || e.key === 'ArrowUp') {
            e.preventDefault();
            select(selected - 1);
        } else if (e.key === 'g') {
            select(0);
        } else if (e.key === 'G') {
            select(scores.length - 1);
        }
    };
    const handleKeyDownRef = useRef(handleKeyDown);
    handleKeyDownRef.current = handleKeyDown;

    useEffect(() => {
        const listener = (e: KeyboardEvent) => handleKeyDownRef.current(e);
        window.addEventListener('keydown', listener);
        return () => window.removeEventListener('keydown', listener);
    }, []);

    useEffect(() => {
        apiFetch('/scores')
            .then(r => r.json())
            .then((loaded: ScoreEntry[]) => {
                setScores(loaded);
                setStatus('loaded');
                // Start on your own score, or else on the first one to beat
                const mine = loaded.findIndex(entry => entry.isMe);
                const ahead = loaded.filter(entry => entry.score >= deviceBest).length;
                setSelected(mine !== -1 ? mine : Math.max(0, ahead - 1));
            })
            .catch(e => {
                console.error('Failed to load scores', e);
                setStatus('failed');
            });
    }, [deviceBest]);

    const mine = scores.findIndex(entry => entry.isMe);
    const best = Math.max(deviceBest, scores[mine]?.score ?? 0);
    const topScore = scores[0]?.score ?? 0;

    let standing = 'You have no kills yet';
    if (mine !== -1) standing = `You are ${PLACES[mine] ?? `${mine + 1}th`}`;
    else if (best > 0) standing = `Your best: ${count(best, 'kill')}`;

    let cmdHint = '';
    if (searchQuery) cmdHint = scores[findPlayer(scores, searchQuery)]?.playerName ?? 'No player with that name';
    else if (commandBuffer.length > 1) cmdHint = COMMANDS.find(item => item.command.startsWith(commandBuffer.trim().toLowerCase()))?.text ?? '';

    return (
        <VimLayout
            gutterLines={60}
            vimMode={isSearch ? 'SEARCH' : commandBuffer ? 'COMMAND' : 'NORMAL'}
            commandBuffer={commandBuffer}
            cmdHint={cmdHint}
            filename="Leaderboard"
            statusShortcuts="j/k, /name"
        >
            <main className="dash board">
                <div className="board-head">
                    <div>
                        <h1 className="dash-name">Leaderboard</h1>
                        <p className="dash-best">{standing}</p>
                        <p className="board-goal">{scores[selected] && getGoal(scores[selected], best)}</p>
                    </div>
                    <nav>
                        {BUTTONS.map(({ command, text }) => (
                            <button key={command} type="button" className="dash-item" onClick={() => runCommand(command)}>
                                <code>{command}</code>
                                {text}
                            </button>
                        ))}
                    </nav>
                </div>

                {status === 'loading' && <p className="board-note">Loading the scores...</p>}
                {status === 'failed' && <p className="board-note">Could not load the scores. Try again later.</p>}
                {status === 'loaded' && scores.length === 0 && <p className="board-note">No scores yet. Play a game to be the first.</p>}

                <ol ref={listRef} className="board-list">
                    {scores.map((entry, i) => (
                        <li
                            key={entry._id}
                            className={`board-row${entry.isMe ? ' is-me' : ''}${i === selected ? ' is-selected' : ''}`}
                            onMouseEnter={() => setSelected(i)}
                        >
                            <span className="board-rank">{i + 1}</span>
                            <span>{highlight(entry.playerName, searchQuery)}</span>
                            <span
                                className="board-bar"
                                aria-hidden="true"
                                style={{ '--n': topScore > 0 ? Math.ceil(entry.score / topScore * BAR_LENGTH) : 0 } as CSSProperties}
                            />
                            <span>{entry.score}</span>
                            <span className="board-date">{timeAgo(entry.date)}</span>
                        </li>
                    ))}
                </ol>
            </main>
        </VimLayout>
    );
}
