'use client';

import React, { useEffect, useState } from 'react';
import Link from 'next/link';
import { createPortal } from 'react-dom';
import { AnimatePresence, motion } from 'framer-motion';
import { X } from 'lucide-react';

interface LogoProps {
    size?: 'sm' | 'md' | 'lg';
    className?: string;
    showText?: boolean;
    expandable?: boolean;
}

export function Logo({
    size = 'md',
    className = '',
    showText = true,
    expandable = true,
}: LogoProps) {
    const [previewOpen, setPreviewOpen] = useState(false);
    const [mounted, setMounted] = useState(false);

    useEffect(() => {
        setMounted(true);
    }, []);

    useEffect(() => {
        if (!previewOpen) return;
        const onKeyDown = (e: KeyboardEvent) => {
            if (e.key === 'Escape') setPreviewOpen(false);
        };
        document.addEventListener('keydown', onKeyDown);
        return () => document.removeEventListener('keydown', onKeyDown);
    }, [previewOpen]);

    const sizes = {
        sm: { icon: 'w-8 h-8', text: 'text-sm' },
        md: { icon: 'w-10 h-10', text: 'text-lg' },
        lg: { icon: 'w-16 h-16', text: 'text-3xl' },
    };

    const currentSize = sizes[size];

    const avatarBadge = (
        <div
            className={`relative ${currentSize.icon} flex items-center justify-center rounded-full overflow-hidden shrink-0 p-[2px] bg-gradient-to-br from-emerald-500 via-blue-500 to-violet-500 shadow-sm hover:scale-105 transition-transform duration-200`}
        >
            <img
                src="/logo-avatar.jpg"
                alt="getmygit logo"
                className="w-full h-full object-cover rounded-full bg-white dark:bg-[#030014]"
            />
        </div>
    );

    return (
        <>
            <div className={`flex items-center gap-3 ${className}`}>
                {expandable ? (
                    <button
                        type="button"
                        onClick={(e) => {
                            e.preventDefault();
                            e.stopPropagation();
                            setPreviewOpen(true);
                        }}
                        aria-label="Preview website logo"
                        title="Click to enlarge logo"
                        className="inline-flex items-center justify-center rounded-full cursor-pointer focus:outline-none"
                    >
                        {avatarBadge}
                    </button>
                ) : (
                    avatarBadge
                )}

                {showText && (
                    <Link
                        href="/"
                        className={`font-display font-bold tracking-[0.1em] transition-all duration-300 ${currentSize.text} text-transparent bg-clip-text bg-gradient-to-r from-gray-900 via-gray-700 to-gray-900 dark:from-zinc-100 dark:via-zinc-300 dark:to-zinc-100 hover:from-indigo-500 hover:to-cyan-500`}
                    >
                        getmygit
                    </Link>
                )}
            </div>

            {mounted &&
                expandable &&
                createPortal(
                    <AnimatePresence>
                        {previewOpen && (
                            <motion.div
                                initial={{ opacity: 0 }}
                                animate={{ opacity: 1 }}
                                exit={{ opacity: 0 }}
                                transition={{ duration: 0.16 }}
                                onClick={() => setPreviewOpen(false)}
                                className="fixed inset-0 z-[9999] bg-black/60 backdrop-blur-md flex items-center justify-center p-4"
                            >
                                <motion.div
                                    role="dialog"
                                    aria-modal="true"
                                    aria-label="getmygit logo preview"
                                    initial={{ opacity: 0, scale: 0.9 }}
                                    animate={{ opacity: 1, scale: 1 }}
                                    exit={{ opacity: 0, scale: 0.92 }}
                                    transition={{ duration: 0.18, ease: 'easeOut' }}
                                    onClick={(e) => e.stopPropagation()}
                                    className="relative max-w-sm w-full bg-white dark:bg-[#0c0c10] border border-black/10 dark:border-white/15 rounded-3xl p-5 shadow-2xl space-y-3"
                                >
                                    <div className="flex items-center justify-between">
                                        <span className="font-display font-bold text-base tracking-wider text-gray-900 dark:text-white">
                                            getmygit
                                        </span>
                                        <button
                                            type="button"
                                            onClick={() => setPreviewOpen(false)}
                                            aria-label="Close logo preview"
                                            className="p-1.5 rounded-xl bg-black/[0.05] dark:bg-white/10 text-gray-600 dark:text-zinc-300 hover:text-gray-900 dark:hover:text-white transition-colors cursor-pointer"
                                        >
                                            <X size={16} />
                                        </button>
                                    </div>

                                    <div className="rounded-2xl overflow-hidden border border-black/10 dark:border-white/10 bg-gray-100 dark:bg-black">
                                        <img
                                            src="/logo-avatar.jpg"
                                            alt="getmygit logo enlarged"
                                            className="w-full h-auto max-h-[65vh] object-contain"
                                        />
                                    </div>

                                    <p className="text-[11px] font-mono text-center text-gray-500 dark:text-zinc-400">
                                        Click outside or press Esc to close
                                    </p>
                                </motion.div>
                            </motion.div>
                        )}
                    </AnimatePresence>,
                    document.body
                )}
        </>
    );
}
