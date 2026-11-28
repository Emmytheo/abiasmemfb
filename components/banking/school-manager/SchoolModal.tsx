"use client"

import * as React from "react"
import { createPortal } from "react-dom"
import { motion } from "framer-motion"
import { X } from "lucide-react"

interface SchoolModalProps {
    title: string
    subtitle?: string
    onClose: () => void
    maxWidth?: "md" | "lg"
    children: React.ReactNode
}

/**
 * Full-viewport portal modal that mounts directly onto document.body at z-[200]
 * so it NEVER suffers from parent `space-y-*` top-margin gaps, sidebar/header
 * z-index clashes, or `overflow-auto` clipping on any screen size.
 */
export function SchoolModal({
    title,
    subtitle,
    onClose,
    maxWidth = "lg",
    children,
}: SchoolModalProps) {
    const [mounted, setMounted] = React.useState(false)

    React.useEffect(() => {
        setMounted(true)
        const prevOverflow = document.body.style.overflow
        document.body.style.overflow = "hidden"

        const onKey = (e: KeyboardEvent) => {
            if (e.key === "Escape") onClose()
        }
        window.addEventListener("keydown", onKey)
        return () => {
            document.body.style.overflow = prevOverflow
            window.removeEventListener("keydown", onKey)
        }
    }, [onClose])

    if (!mounted) return null

    return createPortal(
        <div
            role="dialog"
            aria-modal="true"
            aria-label={title}
            className="fixed inset-0 z-[200] !m-0 flex items-end sm:items-center justify-center p-0 sm:p-4"
        >
            {/* Full-viewport seamless dimmed backdrop */}
            <motion.div
                initial={{ opacity: 0 }}
                animate={{ opacity: 1 }}
                exit={{ opacity: 0 }}
                transition={{ duration: 0.16 }}
                onClick={onClose}
                className="fixed inset-0 bg-slate-950/65 backdrop-blur-md"
            />

            {/* Dialog card (bottom sheet on mobile, centered card on sm+) */}
            <motion.div
                initial={{ opacity: 0, y: 18, scale: 0.98 }}
                animate={{ opacity: 1, y: 0, scale: 1 }}
                exit={{ opacity: 0, y: 12, scale: 0.98 }}
                transition={{ duration: 0.18, ease: "easeOut" }}
                className={`relative z-10 w-full ${
                    maxWidth === "md" ? "sm:max-w-md" : "sm:max-w-lg"
                } rounded-t-3xl sm:rounded-2xl border border-border/90 bg-card text-card-foreground shadow-2xl overflow-hidden max-h-[90dvh] flex flex-col`}
            >
                {/* Mobile drag handle indicator */}
                <div className="sm:hidden flex justify-center pt-2.5 pb-0.5 shrink-0">
                    <div className="h-1 w-10 rounded-full bg-muted-foreground/30" />
                </div>

                <div className="px-5 py-3.5 sm:py-4 border-b border-border/80 flex items-start justify-between gap-3 shrink-0">
                    <div className="min-w-0">
                        <h3 className="text-base font-black tracking-tight leading-snug">{title}</h3>
                        {subtitle && (
                            <p className="text-xs text-muted-foreground mt-0.5 leading-relaxed">{subtitle}</p>
                        )}
                    </div>
                    <button
                        type="button"
                        onClick={onClose}
                        aria-label="Close modal"
                        className="p-1.5 rounded-xl text-muted-foreground hover:text-foreground hover:bg-muted transition-colors shrink-0"
                    >
                        <X className="h-4 w-4" />
                    </button>
                </div>

                <div className="p-5 overflow-y-auto overscroll-contain pb-7 sm:pb-5">{children}</div>
            </motion.div>
        </div>,
        document.body
    )
}
