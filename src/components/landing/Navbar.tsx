'use client';

import Link from 'next/link';
import {
    BookOpen,
    ChevronDown,
    History,
    Layers,
    LayoutDashboard,
    Sparkles,
    Workflow,
    GitPullRequest,
    Home,
} from 'lucide-react';
import { usePathname } from 'next/navigation';
import { useState, useEffect, useRef } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import { ThemeToggle } from '@/components/theme/ThemeToggle';
import { TokenSettings } from '@/components/theme/TokenSettings';
import { Logo } from '@/components/ui/Logo';
import { useAuth } from '@/context/AuthContext';

export function Navbar() {
    const [scrolled, setScrolled] = useState(false);
    const [menuOpen, setMenuOpen] = useState(false);
    const menuRef = useRef<HTMLDivElement>(null);
    const { user } = useAuth();
    const pathname = usePathname();

    const isLanding = pathname === '/';

    useEffect(() => {
        const handleScroll = () => setScrolled(window.scrollY > 20);
        window.addEventListener('scroll', handleScroll);
        return () => window.removeEventListener('scroll', handleScroll);
    }, []);

    useEffect(() => {
        setMenuOpen(false);
    }, [pathname]);

    useEffect(() => {
        const handleClickOutside = (e: MouseEvent) => {
            if (menuRef.current && !menuRef.current.contains(e.target as Node)) {
                setMenuOpen(false);
            }
        };
        document.addEventListener('mousedown', handleClickOutside);
        return () => document.removeEventListener('mousedown', handleClickOutside);
    }, []);

    const showGlass = scrolled || !isLanding;

    const primaryLinkClass = (href: string, activeColor: string, inactiveColor: string) =>
        `px-3.5 py-2 text-[11px] font-display tracking-[0.12em] whitespace-nowrap rounded-lg transition-all duration-200 uppercase ${
            pathname === href
                ? activeColor
                : `${inactiveColor} hover:bg-black/[0.04] dark:hover:bg-white/[0.06]`
        }`;

    return (
        <div className="fixed top-5 left-0 right-0 z-50 flex justify-center px-4 sm:px-6 pointer-events-none">
            <nav
                className={`
                    transition-all duration-700 ease-[cubic-bezier(0.16,1,0.3,1)] pointer-events-auto
                    ${showGlass
                        ? 'py-2.5 bg-white/75 dark:bg-[#0a0814]/70 backdrop-blur-2xl border border-black/[0.06] dark:border-white/[0.08] shadow-[0_8px_32px_rgba(0,0,0,0.06)] dark:shadow-[0_8px_32px_rgba(0,0,0,0.4)]'
                        : 'py-4 bg-transparent border border-transparent shadow-none'
                    }
                    rounded-2xl px-4 sm:px-6 flex items-center justify-between gap-3
                    w-full max-w-6xl
                `}
            >
                {/* Logo (click opens enlarged preview on the existing page) */}
                <div className="shrink-0">
                    <Logo size="md" />
                </div>

                {/* Clean Core Navigation + Arrow Menu */}
                <div ref={menuRef} className="relative flex items-center">
                    <div className="hidden lg:flex items-center gap-1 bg-black/[0.03] dark:bg-white/[0.03] rounded-xl border border-black/[0.05] dark:border-white/[0.05] px-1.5 py-1">
                        <Link
                            href="/analyze-repo"
                            className={primaryLinkClass(
                                '/analyze-repo',
                                'bg-cyan-500/15 text-cyan-700 dark:text-cyan-300 font-semibold',
                                'text-cyan-600 dark:text-cyan-400 hover:text-cyan-700 dark:hover:text-cyan-300'
                            )}
                        >
                            Repo Analyser
                        </Link>
                        <Link
                            href="/review"
                            className={primaryLinkClass(
                                '/review',
                                'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 font-semibold',
                                'text-emerald-600 dark:text-emerald-400 hover:text-emerald-700 dark:hover:text-emerald-300'
                            )}
                        >
                            AI Review
                        </Link>
                        <Link
                            href="/code-fixer"
                            className={primaryLinkClass(
                                '/code-fixer',
                                'bg-violet-500/15 text-violet-700 dark:text-violet-300 font-semibold',
                                'text-violet-600 dark:text-violet-400 hover:text-violet-700 dark:hover:text-violet-300'
                            )}
                        >
                            Code Fixer
                        </Link>
                        <Link
                            href="/analyze-pr"
                            className={primaryLinkClass(
                                '/analyze-pr',
                                'bg-blue-500/15 text-blue-700 dark:text-blue-300 font-semibold',
                                'text-blue-600 dark:text-blue-400 hover:text-blue-700 dark:hover:text-blue-300'
                            )}
                        >
                            PR Intel
                        </Link>

                        <div className="w-px h-4 bg-black/[0.08] dark:bg-white/[0.08] mx-0.5" />

                        <button
                            type="button"
                            onClick={() => setMenuOpen((prev) => !prev)}
                            aria-expanded={menuOpen}
                            aria-label="More navigation options"
                            title="More navigation options"
                            className={`px-2.5 py-2 rounded-lg transition-all duration-200 flex items-center gap-1 text-[11px] font-display tracking-[0.12em] uppercase whitespace-nowrap cursor-pointer ${
                                menuOpen
                                    ? 'bg-black/[0.07] dark:bg-white/[0.1] text-gray-900 dark:text-white'
                                    : 'text-gray-500 dark:text-gray-400 hover:text-black dark:hover:text-white hover:bg-black/[0.04] dark:hover:bg-white/[0.06]'
                            }`}
                        >
                            <span>More</span>
                            <ChevronDown
                                size={14}
                                className={`transition-transform duration-200 ${menuOpen ? 'rotate-180' : ''}`}
                            />
                        </button>
                    </div>

                    {/* Compact Links + Arrow Button (< 1024px) */}
                    <div className="flex lg:hidden items-center gap-1.5">
                        <Link
                            href="/analyze-repo"
                            className="hidden sm:inline-flex px-2.5 py-1.5 text-[10px] font-display tracking-wider uppercase whitespace-nowrap rounded-lg bg-cyan-500/10 text-cyan-600 dark:text-cyan-400 border border-cyan-500/20"
                        >
                            Repo
                        </Link>
                        <Link
                            href="/review"
                            className="hidden sm:inline-flex px-2.5 py-1.5 text-[10px] font-display tracking-wider uppercase whitespace-nowrap rounded-lg bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 border border-emerald-500/20"
                        >
                            Review
                        </Link>
                        <Link
                            href="/code-fixer"
                            className="hidden sm:inline-flex px-2.5 py-1.5 text-[10px] font-display tracking-wider uppercase whitespace-nowrap rounded-lg bg-violet-500/10 text-violet-600 dark:text-violet-400 border border-violet-500/20"
                        >
                            Fixer
                        </Link>
                        <button
                            type="button"
                            onClick={() => setMenuOpen((prev) => !prev)}
                            aria-expanded={menuOpen}
                            aria-label="More navigation options"
                            className="px-2 py-1.5 rounded-lg bg-black/[0.04] dark:bg-white/[0.06] border border-black/[0.06] dark:border-white/[0.08] text-gray-600 dark:text-zinc-300 cursor-pointer flex items-center gap-1 text-[10px] font-display uppercase"
                        >
                            <span className="sm:hidden">Menu</span>
                            <ChevronDown
                                size={14}
                                className={`transition-transform duration-200 ${menuOpen ? 'rotate-180' : ''}`}
                            />
                        </button>
                    </div>

                    {/* Remaining Options Dropdown */}
                    <AnimatePresence>
                        {menuOpen && (
                            <motion.div
                                initial={{ opacity: 0, y: 8, scale: 0.96 }}
                                animate={{ opacity: 1, y: 0, scale: 1 }}
                                exit={{ opacity: 0, y: 6, scale: 0.96 }}
                                transition={{ duration: 0.15, ease: 'easeOut' }}
                                className="absolute top-full mt-3 right-0 w-56 rounded-2xl bg-white/95 dark:bg-zinc-950/95 backdrop-blur-2xl border border-black/[0.08] dark:border-white/10 shadow-2xl p-2 z-[100]"
                            >
                                <div className="px-2.5 py-1.5 text-[10px] font-mono font-bold uppercase tracking-widest text-gray-400 dark:text-zinc-500">
                                    Workspace
                                </div>
                                <Link
                                    href="/"
                                    onClick={() => setMenuOpen(false)}
                                    className="flex items-center gap-2.5 px-3 py-2 rounded-xl text-xs font-medium text-gray-700 dark:text-zinc-200 hover:bg-black/[0.04] dark:hover:bg-white/[0.06] transition-colors"
                                >
                                    <Home size={14} className="text-zinc-500" />
                                    Home
                                </Link>
                                <Link
                                    href="/analyze-repo"
                                    onClick={() => setMenuOpen(false)}
                                    className="flex sm:hidden items-center gap-2.5 px-3 py-2 rounded-xl text-xs font-medium text-cyan-600 dark:text-cyan-400 hover:bg-black/[0.04] dark:hover:bg-white/[0.06] transition-colors"
                                >
                                    <GitPullRequest size={14} />
                                    Repo Analyser
                                </Link>
                                <Link
                                    href="/review"
                                    onClick={() => setMenuOpen(false)}
                                    className="flex sm:hidden items-center gap-2.5 px-3 py-2 rounded-xl text-xs font-medium text-emerald-600 dark:text-emerald-400 hover:bg-black/[0.04] dark:hover:bg-white/[0.06] transition-colors"
                                >
                                    <Sparkles size={14} />
                                    AI Review
                                </Link>
                                <Link
                                    href="/code-fixer"
                                    onClick={() => setMenuOpen(false)}
                                    className="flex sm:hidden items-center gap-2.5 px-3 py-2 rounded-xl text-xs font-medium text-violet-600 dark:text-violet-400 hover:bg-black/[0.04] dark:hover:bg-white/[0.06] transition-colors"
                                >
                                    <Layers size={14} />
                                    Code Fixer
                                </Link>
                                <Link
                                    href="/history"
                                    onClick={() => setMenuOpen(false)}
                                    className="flex items-center gap-2.5 px-3 py-2 rounded-xl text-xs font-medium text-gray-700 dark:text-zinc-200 hover:bg-black/[0.04] dark:hover:bg-white/[0.06] transition-colors"
                                >
                                    <History size={14} className="text-blue-500" />
                                    Review History
                                </Link>
                                <Link
                                    href="/analyze-pr"
                                    onClick={() => setMenuOpen(false)}
                                    className="flex lg:hidden items-center gap-2.5 px-3 py-2 rounded-xl text-xs font-medium text-gray-700 dark:text-zinc-200 hover:bg-black/[0.04] dark:hover:bg-white/[0.06] transition-colors"
                                >
                                    <GitPullRequest size={14} className="text-blue-500" />
                                    PR Intel
                                </Link>
                                {user && (
                                    <Link
                                        href="/dashboard"
                                        onClick={() => setMenuOpen(false)}
                                        className="flex items-center gap-2.5 px-3 py-2 rounded-xl text-xs font-medium text-gray-700 dark:text-zinc-200 hover:bg-black/[0.04] dark:hover:bg-white/[0.06] transition-colors"
                                    >
                                        <LayoutDashboard size={14} className="text-emerald-500" />
                                        Dashboard
                                    </Link>
                                )}

                                <div className="my-1.5 border-t border-black/[0.06] dark:border-white/10" />
                                <div className="px-2.5 py-1 text-[10px] font-mono font-bold uppercase tracking-widest text-gray-400 dark:text-zinc-500">
                                    Explore
                                </div>

                                <Link
                                    href="/#story"
                                    onClick={() => setMenuOpen(false)}
                                    className="flex items-center gap-2.5 px-3 py-2 rounded-xl text-xs font-medium text-gray-600 dark:text-zinc-300 hover:bg-black/[0.04] dark:hover:bg-white/[0.06] transition-colors"
                                >
                                    <BookOpen size={14} className="text-zinc-400" />
                                    Story
                                </Link>
                                <Link
                                    href="/#features"
                                    onClick={() => setMenuOpen(false)}
                                    className="flex items-center gap-2.5 px-3 py-2 rounded-xl text-xs font-medium text-gray-600 dark:text-zinc-300 hover:bg-black/[0.04] dark:hover:bg-white/[0.06] transition-colors"
                                >
                                    <Layers size={14} className="text-zinc-400" />
                                    Features
                                </Link>
                                <Link
                                    href="/#how-it-works"
                                    onClick={() => setMenuOpen(false)}
                                    className="flex items-center gap-2.5 px-3 py-2 rounded-xl text-xs font-medium text-gray-600 dark:text-zinc-300 hover:bg-black/[0.04] dark:hover:bg-white/[0.06] transition-colors"
                                >
                                    <Workflow size={14} className="text-zinc-400" />
                                    How it Works
                                </Link>
                                <Link
                                    href="/#prospects"
                                    onClick={() => setMenuOpen(false)}
                                    className="flex items-center gap-2.5 px-3 py-2 rounded-xl text-xs font-medium text-purple-600 dark:text-purple-400 hover:bg-purple-500/10 transition-colors"
                                >
                                    <Sparkles size={14} />
                                    Prospects
                                </Link>
                            </motion.div>
                        )}
                    </AnimatePresence>
                </div>

                {/* Right Actions */}
                <div className="flex items-center gap-2 sm:gap-2.5 shrink-0">
                    <TokenSettings />
                    <ThemeToggle />
                </div>
            </nav>
        </div>
    );
}
