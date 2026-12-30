import React, { createContext, useContext, useState, useEffect, useCallback } from 'react';
import { apiFetch, loadUser, saveUser, User } from '../api';

interface AuthContextType {
    user: User | null;
    /** Exchanges a Google credential for a login on the score server; rejects if that fails. */
    login: (credential: string) => Promise<void>;
    logout: () => void;
    loginAsGuest: () => void;
    isLoading: boolean;
}

const AuthContext = createContext<AuthContextType | null>(null);

export function AuthProvider({ children }: { children: React.ReactNode }) {
    const [user, setUser] = useState<User | null>(null);
    const [isLoading, setIsLoading] = useState(true);

    const changeUser = useCallback((next: User | null) => {
        saveUser(next);
        setUser(next);
        // The Phaser scene reads the name from here; guests have none
        (window as any).googlePlayerName = next?.token ? next.name.substring(0, 10).toUpperCase() : undefined;
    }, []);

    useEffect(() => {
        changeUser(loadUser());
        setIsLoading(false);
    }, [changeUser]);

    const login = useCallback(async (credential: string) => {
        const res = await apiFetch('/login', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ credential }),
        });
        changeUser(await res.json());
    }, [changeUser]);

    const loginAsGuest = useCallback(() => changeUser({ name: 'Guest' }), [changeUser]);
    const logout = useCallback(() => changeUser(null), [changeUser]);

    return (
        <AuthContext.Provider value={{ user, login, logout, loginAsGuest, isLoading }}>
            {children}
        </AuthContext.Provider>
    );
}

export function useAuth() {
    const ctx = useContext(AuthContext);
    if (!ctx) throw new Error('useAuth must be inside AuthProvider');
    return ctx;
}
