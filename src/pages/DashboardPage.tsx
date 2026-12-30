import { useEffect, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';
import { GameBackground } from '../components/GameBackground';
import { VimLayout } from '../components/VimLayout';
import { ApiError, apiFetch } from '../api';
import { count } from '../format';
import { loadBestScore } from '../game/bestScore';
import { FILE_TYPES, FILE_TYPE_NAMES, FileTypeName, isFileType } from '../game/fileTypes';
import { TOWER_TYPES, TowerType, getBaseCost } from '../game/entities/TowerTypes';
import './dashboard.css';

interface PersonalStats {
    gamesPlayed: number;
    bestScore: number;
}

interface TopScore {
    playerName: string;
    score: number;
    isMe: boolean;
}

const MENU = [
    { command: ':play', text: 'Enter the arena' },
    { command: ':tutorial', text: 'Learn it by playing' },
    { command: ':lb', text: 'See the top scores' },
    { command: ':q!', text: 'Log out' }
];

const TOWERS = [
    { ...TOWER_TYPES.sniper, register: 's', summary: 'Hits from far away.' },
    { ...TOWER_TYPES.rapid, register: 'r', summary: 'Fast, but only up close.' },
    { ...TOWER_TYPES.pulse, register: 'p', summary: 'Hits everything around it.' },
    { ...TOWER_TYPES.bomb, register: 'b', summary: 'Slow, but hits groups.' }
];

const STATS: Array<{ name: string; get: (tower: TowerType) => number }> = [
    { name: 'Damage', get: tower => tower.damage },
    { name: 'Range', get: tower => tower.range },
    { name: 'Speed', get: tower => tower.fireRate },
    { name: 'Health', get: tower => tower.maxHp }
];
const BAR_LENGTH = 8;

const KEY_GROUPS: Array<{ title: string; keys: Array<{ caps: string[]; text: string }> }> = [
    {
        title: 'Move', keys: [
            { caps: ['h', 'j', 'k', 'l'], text: 'Left, down, up, right' },
            { caps: ['w', 'b'], text: 'Next or last word' },
            { caps: ['/', 'a'], text: 'Find and hit enemy a' },
            { caps: ['Esc'], text: 'Back to moving' }
        ]
    },
    {
        title: 'Fight', keys: [
            { caps: ['w', 'b'], text: 'Hit all you pass, free' },
            { caps: ['d', 'w'], text: 'Delete word and enemy' },
            { caps: ['i'], text: 'Type a wall' },
            { caps: [':ult'], text: 'Destroy all, 20 energy' }
        ]
    },
    {
        title: 'Build', keys: [
            { caps: ['"', 's', 'p'], text: 'Build a Sniper' },
            { caps: ['v', 'y', 'p'], text: 'Copy a tower' },
            { caps: [':mute'], text: 'Sound off or on' },
            { caps: [':wq'], text: 'Save score and leave' }
        ]
    }
];

const loadDemo = () => import('../game/scenes/DemoArena').then(module => module.DemoArena);
const canAnimate = () => !matchMedia('(prefers-reduced-motion: reduce)').matches;

function getRival(best: number, scores: TopScore[]) {
    const ahead = scores.filter(entry => !entry.isMe && entry.score > best);
    return ahead.length > 0 ? ahead.reduce((next, entry) => (entry.score < next.score ? entry : next)) : null;
}

export default function DashboardPage() {
    const { user, logout, isLoading } = useAuth();
    const navigate = useNavigate();
    const [stats, setStats] = useState<PersonalStats | null>(null);
    const [topScores, setTopScores] = useState<TopScore[] | null>(null);
    const [deviceBest] = useState(loadBestScore);
    const [commandBuffer, setCommandBuffer] = useState('');
    const [vimMode, setVimMode] = useState<'NORMAL' | 'COMMAND'>('NORMAL');
    const [selected, setSelected] = useState(0);
    const [litKey, setLitKey] = useState('');
    const [fileType, setFileType] = useState<FileTypeName>('txt');

    const cmdRef = useRef(commandBuffer);
    cmdRef.current = commandBuffer;
    const selectedRef = useRef(selected);
    selectedRef.current = selected;
    const fileTypeRef = useRef(fileType);
    fileTypeRef.current = fileType;
    const bodyRef = useRef<HTMLDivElement>(null);
    const pendingG = useRef(false);

    const runCommand = (command: string) => {
        const [name, argument] = command.split(/\s+/);
        if (name === ':play') navigate(`/play/${isFileType(argument) ? argument : fileTypeRef.current}`);
        else if (command === ':tutorial') navigate('/tutorial');
        else if (command === ':leaderboard' || command === ':lb') navigate('/leaderboard');
        else if (command === ':q!' || command === ':q') {
            logout();
            navigate('/', { replace: true });
        }
    };

    useEffect(() => {
        if (!isLoading && !user) navigate('/', { replace: true });
    }, [user, isLoading, navigate]);

    useEffect(() => {
        let litTimer = 0;
        const handleKeyDown = (e: KeyboardEvent) => {
            const inCmd = cmdRef.current.startsWith(':');

            setLitKey(e.key === 'Escape' ? 'Esc' : e.key);
            clearTimeout(litTimer);
            litTimer = window.setTimeout(() => setLitKey(''), 120);

            if (e.key === 'Escape') {
                setCommandBuffer('');
                setVimMode('NORMAL');
                pendingG.current = false;
                return;
            }
            if (e.key === 'Enter') {
                if (inCmd) {
                    runCommand(cmdRef.current.trim().toLowerCase());
                    setCommandBuffer('');
                    setVimMode('NORMAL');
                } else if (!(e.target instanceof Element && e.target.closest('a, button'))) {
                    runCommand(MENU[selectedRef.current].command);
                }
                return;
            }
            if (e.key === 'Backspace') {
                if (inCmd) setCommandBuffer(prev => prev.slice(0, -1));
                if (cmdRef.current.length <= 1) setVimMode('NORMAL');
                return;
            }

            if (e.key === ':' && !inCmd) {
                setCommandBuffer(':');
                setVimMode('COMMAND');
                pendingG.current = false;
                return;
            }
            if (inCmd && e.key.length === 1 && !e.ctrlKey && !e.metaKey) {
                setCommandBuffer(prev => prev + e.key);
                return;
            }

            const el = bodyRef.current;
            if (!el) return;

            const LINE = 48;
            const scrollBy = (top: number) => {
                e.preventDefault();
                el.scrollBy({ top, behavior: 'smooth' });
            };
            const isSecondG = pendingG.current && e.key === 'g';
            pendingG.current = false;

            if (e.ctrlKey) {
                if (e.key === 'd') scrollBy(el.clientHeight / 2);
                else if (e.key === 'u') scrollBy(-el.clientHeight / 2);
                else if (e.key === 'f') scrollBy(el.clientHeight - LINE);
                else if (e.key === 'b') scrollBy(-el.clientHeight + LINE);
            } else if (e.key === 'j' || e.key === 'ArrowDown') {
                if (selectedRef.current < MENU.length - 1) {
                    e.preventDefault();
                    setSelected(selectedRef.current + 1);
                } else scrollBy(LINE);
            } else if (e.key === 'k' || e.key === 'ArrowUp') {
                if (el.scrollTop > 0) scrollBy(-LINE);
                else {
                    e.preventDefault();
                    setSelected(Math.max(0, selectedRef.current - 1));
                }
            } else if (['h', 'l', 'ArrowLeft', 'ArrowRight'].includes(e.key)) {
                e.preventDefault();
                const step = e.key === 'h' || e.key === 'ArrowLeft' ? -1 : 1;
                const index = FILE_TYPE_NAMES.indexOf(fileTypeRef.current) + step;
                setFileType(FILE_TYPE_NAMES[(index + FILE_TYPE_NAMES.length) % FILE_TYPE_NAMES.length]);
            } else if (e.key === 'G') {
                setSelected(MENU.length - 1);
                scrollBy(el.scrollHeight);
            } else if (isSecondG) {
                setSelected(0);
                scrollBy(-el.scrollHeight);
            } else if (e.key === 'g') {
                pendingG.current = true;
                setTimeout(() => { pendingG.current = false; }, 800);
            }
        };
        window.addEventListener('keydown', handleKeyDown);
        return () => {
            window.removeEventListener('keydown', handleKeyDown);
            clearTimeout(litTimer);
        };
    }, [navigate, logout]);

    useEffect(() => {
        if (!user?.token) return;
        apiFetch('/me/stats')
            .then(r => r.json())
            .then(setStats)
            .catch(e => {
                if (e instanceof ApiError && e.status === 401) logout();
                else console.error('Failed to load stats', e);
            });
    }, [user, logout]);

    useEffect(() => {
        apiFetch('/scores')
            .then(r => r.json())
            .then(setTopScores)
            .catch(e => console.error('Failed to load the top scores', e));
    }, []);

    if (isLoading || !user) return null;

    const best = Math.max(deviceBest, stats?.bestScore ?? 0);
    const rival = topScores && getRival(best, topScores);
    const games = stats?.gamesPlayed ?? 0;

    const match = commandBuffer.length > 1 && MENU.find(item => item.command.startsWith(commandBuffer.trim().toLowerCase().split(' ')[0]));

    return (
        <VimLayout
            gutterLines={60}
            vimMode={vimMode}
            commandBuffer={commandBuffer}
            cmdHint={match ? match.text : ''}
            filename="Dashboard"
            statusShortcuts="h/l file, j/k and Enter"
            bodyRef={bodyRef}
            gutterLineHeight={28}
        >
            <main className="dash">
                <div className="dash-hero">
                    {canAnimate() && <GameBackground loadScene={loadDemo} />}
                    <div className="dash-menu">
                        <h1 className="dash-name">{user.token ? user.name : 'Guest'}</h1>
                        <p className="dash-best">
                            {best > 0 ? `Best ${count(best, 'kill')}` : 'No kills yet'}
                        </p>
                        <nav>
                            {MENU.map(({ command, text }, i) => (
                                <button
                                    key={command}
                                    type="button"
                                    className={`dash-item${i === selected ? ' is-selected' : ''}`}
                                    onClick={() => runCommand(command)}
                                    onMouseEnter={() => setSelected(i)}
                                    onFocus={() => setSelected(i)}
                                >
                                    <code>{command}</code>
                                    {text}
                                </button>
                            ))}
                        </nav>
                        <div className="dash-files" role="group" aria-label="File type">
                            {FILE_TYPE_NAMES.map(name => (
                                <button
                                    key={name}
                                    type="button"
                                    className={name === fileType ? 'is-chosen' : ''}
                                    aria-pressed={name === fileType}
                                    onMouseDown={e => e.preventDefault()}
                                    onClick={() => setFileType(name)}
                                >
                                    {name}
                                </button>
                            ))}
                            <p>{FILE_TYPES[fileType].hint}</p>
                        </div>
                        <p className="dash-rival">
                            {rival && <>Next to beat: <strong>{rival.playerName}</strong> with {count(rival.score, 'kill')}. </>}
                            {!user.token && 'Sign in with Google to keep your scores.'}
                            {games > 0 && `${count(games, 'game')} saved.`}
                        </p>
                    </div>
                </div>

                <section className="dash-section">
                    <h2>Towers</h2>
                    <p>They shoot for you. Enemies come in waves and attack them; when the last one falls, the game is over.</p>
                    <div className="dash-towers">
                        {TOWERS.map(tower => (
                            <div key={tower.name} className="dash-tower">
                                <pre aria-hidden="true">{tower.pattern.map(line => (tower.register === 'p' ? line : line.slice(1))).join('\n')}</pre>
                                <h3>{tower.name.replace(' Tower', '')}</h3>
                                <p>{tower.summary}</p>
                                <div className="dash-build">
                                    {['"', tower.register, 'p'].map((key, i) => <KeyCap key={i} name={key} litKey={litKey} />)}
                                    <span>{getBaseCost(tower.pattern)} energy</span>
                                </div>
                                {STATS.map(({ name, get }) => (
                                    <StatBar key={name} name={name} share={get(tower) / Math.max(...TOWERS.map(get))} />
                                ))}
                            </div>
                        ))}
                    </div>
                </section>

                <section className="dash-section">
                    <h2>Keys</h2>
                    <p>
                        Quick kills with your own keys build a combo and give extra energy. Delete a gold word before it fades to get 20 more.
                        Every fifth wave brings a boss: search its name to jump to it.
                    </p>
                    <div className="dash-keys">
                        {KEY_GROUPS.map(({ title, keys }) => (
                            <div key={title}>
                                <h3>{title}</h3>
                                {keys.map(({ caps, text }) => (
                                    <div key={text} className="dash-key">
                                        <span className="dash-caps">{caps.map(name => <KeyCap key={name} name={name} litKey={litKey} />)}</span>
                                        {text}
                                    </div>
                                ))}
                            </div>
                        ))}
                    </div>
                </section>
            </main>
        </VimLayout>
    );
}

function KeyCap({ name, litKey }: { name: string; litKey: string }) {
    return <kbd className={`dash-cap${name === litKey ? ' is-lit' : ''}`}>{name}</kbd>;
}

function StatBar({ name, share }: { name: string; share: number }) {
    const full = Math.max(1, Math.round(share * BAR_LENGTH));
    return (
        <div className="dash-stat">
            {name}
            <span className="dash-bar" role="img" aria-label={`${full} of ${BAR_LENGTH}`}>
                {Array.from({ length: BAR_LENGTH }, (_, i) => <i key={i} className={i < full ? 'is-full' : ''} />)}
            </span>
        </div>
    );
}
