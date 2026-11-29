"use client"

import React, { useState } from "react"
import { useRouter } from "next/navigation"
import {
    ShieldAlert,
    RotateCcw,
    ShieldCheck,
    SlidersHorizontal,
    Loader2,
    Building2,
} from "lucide-react"
import { useScope } from "@/context/scope-context"
import { PERSONA_DEFINITIONS } from "@/lib/auth/access-matrix"

/**
 * Persistent top governance bar that renders whenever:
 * 1. A Bank Superadmin is actively testing/operating in a simulated lower-privilege persona
 *    (shows exact enforced role, entity scope, capability count & 1-click Return to Superadmin), OR
 * 2. A Delegated Business/School/Shop personnel is operating under an employer/institution scope.
 */
export function ActivePersonaBanner() {
    const router = useRouter()
    const { accessContext, resetToPrimaryRole } = useScope()
    const [resetting, setResetting] = useState(false)

    if (!accessContext) return null

    const { activeProfile, activeRole, isSimulated, isDelegated, realUser, capabilities } = accessContext
    if (!isSimulated && !isDelegated && !realUser.isStudentSessionOnly) return null

    const def = PERSONA_DEFINITIONS[activeRole]

    const handleReset = async () => {
        setResetting(true)
        try {
            const href = await resetToPrimaryRole()
            router.push(href || "/dashboard")
            router.refresh()
        } finally {
            setResetting(false)
        }
    }

    if (isSimulated) {
        return (
            <div className="w-full border-b border-amber-500/35 bg-amber-500/12 dark:bg-amber-950/50 px-3 sm:px-6 py-2">
                <div className="mx-auto max-w-[1440px] flex flex-wrap items-center justify-between gap-2 text-xs">
                    <div className="flex items-center gap-2.5 min-w-0">
                        <span className="inline-flex items-center gap-1.5 rounded-full bg-amber-500 text-slate-950 px-2.5 py-0.5 text-[10px] font-black uppercase tracking-wider shrink-0 whitespace-nowrap">
                            <ShieldAlert className="h-3 w-3" />
                            Enforced Role Mode
                        </span>
                        <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 min-w-0">
                            <span className="font-black text-foreground truncate">
                                {activeProfile.displayName}
                            </span>
                            <span className="text-muted-foreground hidden sm:inline">•</span>
                            <span className="font-bold text-amber-800 dark:text-amber-300 truncate">
                                {def?.label || activeRole}
                            </span>
                            <span className="hidden md:inline-flex items-center gap-1 rounded-full border border-amber-500/30 bg-background/80 px-2 py-0.5 text-[10px] font-bold text-muted-foreground whitespace-nowrap">
                                {capabilities.length} active cap{capabilities.length === 1 ? "" : "s"} · {activeProfile.scopeLabel}
                            </span>
                        </div>
                    </div>

                    <div className="flex items-center gap-2 shrink-0">
                        <a
                            href="/dashboard/access-matrix"
                            className="inline-flex items-center gap-1 rounded-lg border border-amber-500/35 bg-background/80 hover:bg-background px-2.5 py-1 text-[11px] font-bold text-foreground transition-colors whitespace-nowrap"
                        >
                            <SlidersHorizontal className="h-3 w-3" />
                            <span className="hidden sm:inline">Access Matrix</span>
                        </a>
                        <button
                            type="button"
                            onClick={handleReset}
                            disabled={resetting}
                            className="inline-flex items-center gap-1.5 rounded-lg bg-slate-900 dark:bg-amber-400 text-white dark:text-slate-950 hover:opacity-90 px-2.5 py-1 text-[11px] font-black transition-all whitespace-nowrap cursor-pointer disabled:opacity-60"
                        >
                            {resetting ? (
                                <Loader2 className="h-3 w-3 animate-spin" />
                            ) : (
                                <RotateCcw className="h-3 w-3" />
                            )}
                            Return to Superadmin
                        </button>
                    </div>
                </div>
            </div>
        )
    }

    if (isDelegated) {
        return (
            <div className="w-full border-b border-violet-500/25 bg-violet-500/8 px-3 sm:px-6 py-1.5">
                <div className="mx-auto max-w-[1440px] flex flex-wrap items-center justify-between gap-2 text-xs">
                    <div className="flex items-center gap-2 min-w-0">
                        <span className="inline-flex items-center gap-1 rounded-full bg-violet-600 text-white px-2 py-0.5 text-[10px] font-black uppercase tracking-wider shrink-0 whitespace-nowrap">
                            <Building2 className="h-3 w-3" />
                            Delegated Staff
                        </span>
                        <span className="font-bold text-foreground truncate">
                            {activeProfile.roleTitle}
                        </span>
                        <span className="text-muted-foreground hidden sm:inline truncate">
                            — {activeProfile.scopeLabel} ({capabilities.length} permissions active)
                        </span>
                    </div>
                    <span className="inline-flex items-center gap-1 text-[10px] font-bold text-violet-700 dark:text-violet-300 shrink-0 whitespace-nowrap">
                        <ShieldCheck className="h-3 w-3" />
                        Server-Enforced RBAC
                    </span>
                </div>
            </div>
        )
    }

    return null
}
