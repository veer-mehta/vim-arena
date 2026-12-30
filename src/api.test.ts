import { beforeEach, expect, test, vi } from 'vitest';
import { apiFetch, loadUser, saveUser } from './api';

beforeEach(() => {
    const store = new Map<string, string>();
    vi.stubGlobal('localStorage', {
        getItem: (k: string) => store.get(k) ?? null,
        setItem: (k: string, v: string) => store.set(k, v),
        removeItem: (k: string) => store.delete(k),
    });
});

const reply = (status: number) => vi.stubGlobal('fetch', vi.fn(async () => new Response('{"error":"x"}', { status })));

test('an error reply throws instead of passing as data', async () => {
    reply(500);
    await expect(apiFetch('/scores')).rejects.toMatchObject({ status: 500 });
});

test.each(['https://server.test', 'https://server.test/'])('the server address %s works', async address => {
    reply(200);
    vi.stubEnv('VITE_API_URL', address);
    await apiFetch('/scores');
    expect(vi.mocked(fetch).mock.lastCall![0]).toBe('https://server.test/scores');
    vi.unstubAllEnvs();
});

test('the login is sent only when there is one', async () => {
    reply(200);
    const sent = () => new Headers(vi.mocked(fetch).mock.lastCall![1]!.headers).get('Authorization');
    saveUser({ name: 'Guest' });
    await apiFetch('/scores');
    expect(sent()).toBeNull();
    saveUser({ name: 'Alex', token: 'abc' });
    await apiFetch('/scores');
    expect(sent()).toBe('Bearer abc');
});

test('logins from older versions, which have no token, are dropped', () => {
    saveUser({ name: 'Alex' });
    expect(loadUser()).toBeNull();
    saveUser({ name: 'Guest' });
    expect(loadUser()).toEqual({ name: 'Guest' });
});

test('damaged storage counts as signed out', () => {
    localStorage.setItem('vim_arena_user', '{');
    expect(loadUser()).toBeNull();
});
