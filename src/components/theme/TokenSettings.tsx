'use client';

import React, { useState, useEffect, useRef } from 'react';
import { Key, X, Check, Trash2, HelpCircle, Sparkles } from 'lucide-react';
import { motion, AnimatePresence } from 'framer-motion';
import {
    clearStoredGeminiApiKey,
    GEMINI_KEY_EVENT,
    getStoredGeminiApiKey,
    setStoredGeminiApiKey,
} from '@/lib/geminiKey';

export function TokenSettings() {
    const [isOpen, setIsOpen] = useState(false);
    const [activeTab, setActiveTab] = useState<'github' | 'gemini'>('github');
    const [token, setToken] = useState('');
    const [hasToken, setHasToken] = useState(false);
    const [geminiKeyInput, setGeminiKeyInput] = useState('');
    const [hasGeminiKey, setHasGeminiKey] = useState(false);
    const [saved, setSaved] = useState(false);
    const containerRef = useRef<HTMLDivElement>(null);

    useEffect(() => {
        const updateTokenStatus = () => {
            const cookies = document.cookie.split(';');
            const tokenExists = cookies.some(item => item.trim().startsWith('github-token='));
            setHasToken(tokenExists);
            setHasGeminiKey(Boolean(getStoredGeminiApiKey()));
        };
        updateTokenStatus();
        window.addEventListener(GEMINI_KEY_EVENT, updateTokenStatus);

        const handleClickOutside = (e: MouseEvent) => {
            if (containerRef.current && !containerRef.current.contains(e.target as Node)) {
                setIsOpen(false);
            }
        };

        document.addEventListener('mousedown', handleClickOutside);
        return () => {
            document.removeEventListener('mousedown', handleClickOutside);
            window.removeEventListener(GEMINI_KEY_EVENT, updateTokenStatus);
        };
    }, []);

    const handleSaveGithub = (e: React.FormEvent) => {
        e.preventDefault();
        if (!token.trim()) return;

        document.cookie = `github-token=${token.trim()}; path=/; max-age=31536000; SameSite=Lax`;
        localStorage.setItem('github-token', token.trim());

        setHasToken(true);
        setSaved(true);
        setToken('');

        setTimeout(() => {
            setSaved(false);
            setIsOpen(false);
            window.location.reload();
        }, 800);
    };

    const handleClearGithub = () => {
        document.cookie = 'github-token=; path=/; expires=Thu, 01 Jan 1970 00:00:00 UTC; SameSite=Lax';
        localStorage.removeItem('github-token');

        setHasToken(false);
        setToken('');
        setIsOpen(false);
        window.location.reload();
    };

    const handleSaveGemini = (e: React.FormEvent) => {
        e.preventDefault();
        if (!geminiKeyInput.trim()) return;
        setStoredGeminiApiKey(geminiKeyInput);
        setHasGeminiKey(true);
        setSaved(true);
        setGeminiKeyInput('');
        setTimeout(() => {
            setSaved(false);
            setIsOpen(false);
        }, 700);
    };

    const handleClearGemini = () => {
        clearStoredGeminiApiKey();
        setHasGeminiKey(false);
        setGeminiKeyInput('');
    };

    const anyConfigured = hasToken || hasGeminiKey;

    return (
        <div ref={containerRef} className="relative flex items-center shrink-0">
            <button
                onClick={() => setIsOpen(!isOpen)}
                className={`
                    relative px-3.5 h-9 flex items-center gap-2 rounded-xl transition-all duration-300 group shadow-[0_2px_10px_rgba(0,0,0,0.05)] dark:shadow-none cursor-pointer border text-xs font-semibold uppercase tracking-wider whitespace-nowrap shrink-0
                    ${isOpen || anyConfigured
                        ? 'bg-gradient-to-r from-blue-500/10 to-indigo-500/10 border-blue-500/40 text-blue-600 dark:text-blue-400 shadow-[0_0_15px_rgba(59,130,246,0.12)]'
                        : 'bg-white dark:bg-white/[0.03] border-black/[0.1] dark:border-white/[0.1] text-zinc-500 dark:text-zinc-400 hover:text-blue-600 dark:hover:text-blue-400 hover:border-blue-500/30'
                    }
                `}
                aria-label="API Keys Settings"
                title="GitHub Token & Gemini AI Key Settings"
            >
                <Key size={14} className="group-hover:rotate-12 transition-transform duration-300" />
                <span>API Keys</span>

                {anyConfigured ? (
                    <span className="w-1.5 h-1.5 bg-emerald-500 rounded-full" />
                ) : (
                    <span className="relative flex h-2 w-2">
                        <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-amber-400 opacity-75"></span>
                        <span className="relative inline-flex rounded-full h-2 w-2 bg-amber-500"></span>
                    </span>
                )}
            </button>

            <AnimatePresence>
                {isOpen && (
                    <motion.div
                        initial={{ opacity: 0, y: 10, scale: 0.95 }}
                        animate={{ opacity: 1, y: 0, scale: 1 }}
                        exit={{ opacity: 0, y: 8, scale: 0.95 }}
                        transition={{ duration: 0.15, ease: 'easeOut' }}
                        className="absolute top-full mt-3 right-0 w-80 bg-zinc-950 text-white p-5 rounded-2xl shadow-2xl border border-white/10 z-[100] pointer-events-auto"
                    >
                        <div className="absolute -top-1 right-4 w-2 h-2 bg-zinc-950 border-l border-t border-white/10 rotate-45" />

                        <div className="flex justify-between items-center mb-3">
                            <h3 className="text-xs font-bold uppercase tracking-widest text-zinc-300 flex items-center gap-1.5">
                                <Key className="w-3.5 h-3.5 text-blue-400" />
                                API Credentials
                            </h3>
                            <button
                                onClick={() => setIsOpen(false)}
                                className="p-1 hover:bg-white/10 rounded-lg text-zinc-400 hover:text-white transition-colors cursor-pointer"
                            >
                                <X size={12} />
                            </button>
                        </div>

                        {/* Tabs */}
                        <div className="grid grid-cols-2 gap-1 p-1 rounded-xl bg-white/[0.04] border border-white/10 mb-4">
                            <button
                                type="button"
                                onClick={() => setActiveTab('github')}
                                className={`py-1.5 rounded-lg text-[10px] font-bold uppercase tracking-wider transition-colors flex items-center justify-center gap-1.5 ${
                                    activeTab === 'github' ? 'bg-white text-zinc-950' : 'text-zinc-400 hover:text-white'
                                }`}
                            >
                                GitHub {hasToken && <span className="w-1.5 h-1.5 rounded-full bg-emerald-500" />}
                            </button>
                            <button
                                type="button"
                                onClick={() => setActiveTab('gemini')}
                                className={`py-1.5 rounded-lg text-[10px] font-bold uppercase tracking-wider transition-colors flex items-center justify-center gap-1.5 ${
                                    activeTab === 'gemini' ? 'bg-violet-500 text-white' : 'text-zinc-400 hover:text-white'
                                }`}
                            >
                                <Sparkles size={10} /> Gemini {hasGeminiKey && <span className="w-1.5 h-1.5 rounded-full bg-emerald-400" />}
                            </button>
                        </div>

                        {activeTab === 'github' ? (
                            <>
                                <p className="text-[10px] text-zinc-400 leading-relaxed mb-3">
                                    Set your GitHub Personal Access Token to avoid API rate limits and inspect private repos.
                                </p>

                                <div className="mb-3 p-2.5 rounded-xl bg-white/[0.03] border border-white/5 flex items-center justify-between">
                                    <span className="text-[10px] font-medium text-zinc-400 uppercase">Status</span>
                                    <div className="flex items-center gap-1.5">
                                        {hasToken ? (
                                            <>
                                                <Check className="w-3 h-3 text-emerald-400" />
                                                <span className="text-[10px] font-bold text-emerald-400 uppercase tracking-wider">Configured</span>
                                            </>
                                        ) : (
                                            <>
                                                <span className="w-1.5 h-1.5 bg-zinc-500 rounded-full" />
                                                <span className="text-[10px] font-bold text-zinc-400 uppercase tracking-wider">Not Set</span>
                                            </>
                                        )}
                                    </div>
                                </div>

                                <form onSubmit={handleSaveGithub} className="space-y-3">
                                    <input
                                        type="password"
                                        value={token}
                                        onChange={(e) => setToken(e.target.value)}
                                        placeholder={hasToken ? "••••••••••••••••••••••••" : "Paste token (ghp_...)"}
                                        className="w-full px-3 py-2 bg-white/[0.04] border border-white/10 rounded-xl text-xs focus:outline-none focus:border-blue-400/50 transition-colors font-mono"
                                        required={!hasToken}
                                    />

                                    <div className="flex gap-2">
                                        <button
                                            type="submit"
                                            disabled={saved}
                                            className="flex-1 flex items-center justify-center gap-1.5 py-2 bg-white hover:bg-zinc-100 text-zinc-950 font-bold rounded-xl text-[10px] uppercase tracking-wider transition-colors disabled:opacity-50 cursor-pointer"
                                        >
                                            {saved ? (
                                                <>
                                                    <Check className="w-3 h-3 text-emerald-600" />
                                                    Saved!
                                                </>
                                            ) : (
                                                'Save'
                                            )}
                                        </button>

                                        {hasToken && (
                                            <button
                                                type="button"
                                                onClick={handleClearGithub}
                                                className="p-2 bg-red-500/10 hover:bg-red-500/20 text-red-400 rounded-xl border border-red-500/10 transition-colors flex items-center justify-center cursor-pointer"
                                                title="Clear Stored GitHub Token"
                                            >
                                                <Trash2 className="w-3.5 h-3.5" />
                                            </button>
                                        )}
                                    </div>
                                </form>

                                <div className="mt-4 pt-3 border-t border-white/10 space-y-2">
                                    <h4 className="text-[10px] font-bold text-blue-400 uppercase tracking-widest flex items-center gap-1.5">
                                        <HelpCircle className="w-3.5 h-3.5" />
                                        How to get a token:
                                    </h4>
                                    <ol className="list-decimal list-inside text-[9px] text-zinc-400 space-y-1 leading-relaxed">
                                        <li>
                                            Go to <a href="https://github.com/settings/tokens" target="_blank" rel="noreferrer" className="text-blue-400 hover:text-blue-300 font-semibold underline">GitHub Settings ↗</a>
                                        </li>
                                        <li>Click <strong>Generate new token (classic)</strong> with <code>repo</code> scope.</li>
                                    </ol>
                                </div>
                            </>
                        ) : (
                            <>
                                <p className="text-[10px] text-zinc-400 leading-relaxed mb-3">
                                    Add your Google Gemini API Key to power Code Fixer AI refactoring, multi-pass Code Reviews, and Repository Audits.
                                </p>

                                <div className="mb-3 p-2.5 rounded-xl bg-white/[0.03] border border-white/5 flex items-center justify-between">
                                    <span className="text-[10px] font-medium text-zinc-400 uppercase">Status</span>
                                    <div className="flex items-center gap-1.5">
                                        {hasGeminiKey ? (
                                            <>
                                                <Check className="w-3 h-3 text-emerald-400" />
                                                <span className="text-[10px] font-bold text-emerald-400 uppercase tracking-wider">Active</span>
                                            </>
                                        ) : (
                                            <>
                                                <span className="w-1.5 h-1.5 bg-zinc-500 rounded-full" />
                                                <span className="text-[10px] font-bold text-zinc-400 uppercase tracking-wider">Not Set</span>
                                            </>
                                        )}
                                    </div>
                                </div>

                                <form onSubmit={handleSaveGemini} className="space-y-3">
                                    <input
                                        type="password"
                                        value={geminiKeyInput}
                                        onChange={(e) => setGeminiKeyInput(e.target.value)}
                                        placeholder={hasGeminiKey ? "••••••••••••••••••••••••" : "Paste Gemini key (AIza...)"}
                                        className="w-full px-3 py-2 bg-white/[0.04] border border-white/10 rounded-xl text-xs focus:outline-none focus:border-violet-400/50 transition-colors font-mono"
                                        required={!hasGeminiKey}
                                    />

                                    <div className="flex gap-2">
                                        <button
                                            type="submit"
                                            disabled={saved}
                                            className="flex-1 flex items-center justify-center gap-1.5 py-2 bg-violet-600 hover:bg-violet-500 text-white font-bold rounded-xl text-[10px] uppercase tracking-wider transition-colors disabled:opacity-50 cursor-pointer"
                                        >
                                            {saved ? (
                                                <>
                                                    <Check className="w-3 h-3" />
                                                    Saved!
                                                </>
                                            ) : (
                                                'Save Gemini Key'
                                            )}
                                        </button>

                                        {hasGeminiKey && (
                                            <button
                                                type="button"
                                                onClick={handleClearGemini}
                                                className="p-2 bg-red-500/10 hover:bg-red-500/20 text-red-400 rounded-xl border border-red-500/10 transition-colors flex items-center justify-center cursor-pointer"
                                                title="Clear Stored Gemini Key"
                                            >
                                                <Trash2 className="w-3.5 h-3.5" />
                                            </button>
                                        )}
                                    </div>
                                </form>

                                <div className="mt-4 pt-3 border-t border-white/10 space-y-2">
                                    <h4 className="text-[10px] font-bold text-violet-400 uppercase tracking-widest flex items-center gap-1.5">
                                        <HelpCircle className="w-3.5 h-3.5" />
                                        Get a Gemini API Key:
                                    </h4>
                                    <p className="text-[9px] text-zinc-400 leading-relaxed">
                                        Create a key at{' '}
                                        <a href="https://aistudio.google.com/apikey" target="_blank" rel="noreferrer" className="text-violet-400 hover:text-violet-300 font-semibold underline">
                                            Google AI Studio ↗
                                        </a>{' '}
                                        and paste it above. It stays in your browser storage.
                                    </p>
                                </div>
                            </>
                        )}
                    </motion.div>
                )}
            </AnimatePresence>
        </div>
    );
}
