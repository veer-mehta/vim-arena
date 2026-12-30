const STORAGE_KEY = 'vim_arena_user';

export interface User {
    name: string;
    token?: string;
}

export function loadUser(): User | null {
    try {
        const user = JSON.parse(localStorage.getItem(STORAGE_KEY) ?? 'null') as User | null;
        return user && (user.token || user.name === 'Guest') ? user : null;
    } catch {
        return null;
    }
}

export function saveUser(user: User | null): void {
    if (user) localStorage.setItem(STORAGE_KEY, JSON.stringify(user));
    else localStorage.removeItem(STORAGE_KEY);
}

export class ApiError extends Error {
    constructor(public readonly status: number) {
        super(`Server replied with status ${status}`);
    }
}

export async function apiFetch(path: string, init: RequestInit = {}): Promise<Response> {
    const headers = new Headers(init.headers);
    const token = loadUser()?.token;
    if (token) headers.set('Authorization', `Bearer ${token}`);

    const res = await fetch(`${import.meta.env.VITE_API_URL}`.replace(/\/$/, '') + path, { ...init, headers });
    if (!res.ok) throw new ApiError(res.status);
    return res;
}
