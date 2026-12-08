'use client';

import Link from 'next/link';
import { Sparkles } from 'lucide-react';
import { usePathname } from 'next/navigation';
import { useState, useEffect } from 'react';
import { ThemeToggle } from '@/components/theme/ThemeToggle';
import { TokenSettings } from '@/components/theme/TokenSettings';
import { Logo } from '@/components/ui/Logo';
import { useAuth } from '@/context/AuthContext';

export function Navbar() {
    const [scrolled, setScrolled] = useState(false);
    const { user } = useAuth();
    const pathname = usePathname();

    const isLanding = pathname === '/';

    useEffect(() => {
        const handleScroll = () => setScrolled(window.scrollY > 20);
        window.addEventListener('scroll', handleScroll);
        return () => window.removeEventListener('scroll', handleScroll);
    }, []);

    const showGlass = scrolled || !isLanding;

    return (
        <div className="fixed top-5 left-0 right-0 z-50 flex justify-center px-6 pointer-events-none">
            <nav className={`
                transition-all duration-700 ease-[cubic-bezier(0.16,1,0.3,1)] pointer-events-auto
                ${showGlass 
                    ? 'py-2.5 bg-white/70 dark:bg-[#0a0814]/60 backdrop-blur-2xl border border-black/[0.05] dark:border-white/[0.08] shadow-[0_8px_32px_rgba(0,0,0,0.05)] dark:shadow-[0_8px_32px_rgba(0,0,0,0.4)]' 
                    : 'py-4 bg-transparent border border-transparent shadow-none'
                }
                rounded-2xl px-6 flex items-center justify-between
                w-full max-w-6xl
            `}>
                {/* Logo */}
                <Link href="/" className="group">
                    <Logo size="md" />
                </Link>

                {/* Desktop Links */}
                <div className="hidden lg:flex items-center gap-0.5 bg-black/[0.03] dark:bg-white/[0.03] rounded-xl border border-black/[0.05] dark:border-white/[0.05] px-1.5 py-1">
                    <Link href="/review" className="px-4 py-2 text-[11px] font-display tracking-[0.15em] text-emerald-600 dark:text-emerald-400 hover:text-emerald-700 dark:hover:text-emerald-300 hover:bg-emerald-500/5 dark:hover:bg-emerald-500/10 rounded-lg transition-all duration-200 uppercase">
                        AI Review
                    </Link>
                    <Link href="/code-fixer" className="px-4 py-2 text-[11px] font-display tracking-[0.15em] text-violet-600 dark:text-violet-400 hover:text-violet-700 dark:hover:text-violet-300 hover:bg-violet-500/5 dark:hover:bg-violet-500/10 rounded-lg transition-all duration-200 uppercase">
                        Code Fixer
                    </Link>
                    <Link href="/history" className="px-4 py-2 text-[11px] font-display tracking-[0.15em] text-gray-500 dark:text-gray-400 hover:text-black dark:hover:text-white hover:bg-black/[0.04] dark:hover:bg-white/[0.06] rounded-lg transition-all duration-200 uppercase">
                        History
                    </Link>
                    <Link href="/analyze-pr" className="px-4 py-2 text-[11px] font-display tracking-[0.15em] text-blue-600 dark:text-blue-400 hover:text-blue-700 dark:hover:text-blue-300 hover:bg-blue-500/5 dark:hover:bg-blue-500/10 rounded-lg transition-all duration-200 uppercase">
                        PR Intel
                    </Link>
                    {user && (
                        <Link href="/dashboard" className="px-4 py-2 text-[11px] font-display tracking-[0.15em] text-gray-500 dark:text-gray-400 hover:text-black dark:hover:text-white hover:bg-black/[0.04] dark:hover:bg-white/[0.06] rounded-lg transition-all duration-200 uppercase">
                            Dashboard
                        </Link>
                    )}
                    {['Story', 'Features'].map((item) => (
                        <Link key={item} href={`/#${item.toLowerCase()}`} className="px-4 py-2 text-[11px] font-display tracking-[0.15em] text-gray-500 dark:text-gray-400 hover:text-black dark:hover:text-white hover:bg-black/[0.04] dark:hover:bg-white/[0.06] rounded-lg transition-all duration-200 uppercase">
                            {item}
                        </Link>
                    ))}
                    <Link href="/#how-it-works" className="px-4 py-2 text-[11px] font-display tracking-[0.15em] text-gray-500 dark:text-gray-400 hover:text-black dark:hover:text-white hover:bg-black/[0.04] dark:hover:bg-white/[0.06] rounded-lg transition-all duration-200 uppercase">
                        How it Works
                    </Link>

                    {/* Divider */}
                    <div className="w-px h-5 bg-black/[0.08] dark:bg-white/[0.08] mx-1" />

                    <Link href="/#prospects" className="px-4 py-2 text-[11px] font-display tracking-[0.15em] text-purple-600 dark:text-purple-400 hover:text-purple-700 dark:hover:text-purple-300 hover:bg-purple-500/5 dark:hover:bg-purple-500/10 rounded-lg transition-all duration-200 uppercase flex items-center gap-1.5">
                        <Sparkles className="w-3 h-3" />
                        Prospects
                    </Link>
                </div>

                {/* Right Actions */}
                <div className="flex items-center gap-2 sm:gap-3">
                    <Link href="/review" className="lg:hidden px-2.5 py-1.5 text-[10px] font-display tracking-wider uppercase rounded-lg bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 border border-emerald-500/20">
                        Review
                    </Link>
                    <Link href="/code-fixer" className="lg:hidden px-2.5 py-1.5 text-[10px] font-display tracking-wider uppercase rounded-lg bg-violet-500/10 text-violet-600 dark:text-violet-400 border border-violet-500/20">
                        Fixer
                    </Link>
                    <Link href="/history" className="lg:hidden px-2.5 py-1.5 text-[10px] font-display tracking-wider uppercase rounded-lg bg-black/[0.04] dark:bg-white/[0.05] text-gray-600 dark:text-zinc-300">
                        History
                    </Link>
                    <TokenSettings />
                    <ThemeToggle />
                </div>
            </nav>
        </div>
    );
}
