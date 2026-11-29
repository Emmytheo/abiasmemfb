"use client"

import React from "react"
import { useRouter } from "next/navigation"
import { ShieldOff, Lock, RotateCcw, ArrowRight } from "lucide-react"
import { useScope } from "@/context/scope-context"
import {
    CAPABILITY_CATALOG,
    PERSONA_DEFINITIONS,
    type CapabilityKey,
} from "@/lib/auth/access-matrix"

interface CapabilityGateProps {
    require: CapabilityKey | CapabilityKey[]
    children: React.ReactNode
    title?: string
    fallback?: React.ReactNode
}

/**
 * Clean client-side UI companion to our strict server-side `requireCapability()`.
 * If the active persona lacks the required capability, displays an informative
 * Access Denied & Role Boundary card (never a broken screen or dead buttons!).
 */
export function CapabilityGate({ require, children, title, fallback }: CapabilityGateProps) {
    const router = useRouter()
    const { accessContext, hasAnyCapability, isLoadingScopes, resetToPrimaryRole } = useScope()

    if (isLoadingScopes || !accessContext) {
        return <>{children}</>
    }

    const caps = Array.isArray(require) ? require : [require]
    if (hasAnyCapability(caps)) {
        return <>{children}</>
    }

    if (fallback) return <>{fallback}</>

    const def = PERSONA_DEFINITIONS[accessContext.activeRole]
    const capLabels = caps.map(
        (k) => CAPABILITY_CATALOG.find((c) => c.key === k)?.label || k
    )

    return (
        <div className="mx-auto max-w-2xl my-8 rounded-3xl border border-rose-500/25 bg-card p-6 sm:p-8 shadow-xl">
            <div className="flex items-start gap-4">
                <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl bg-rose-500/12 border border-rose-500/25 text-rose-600 dark:text-rose-400">
                    <ShieldOff className="h-6 w-6" />
                </div>
                <div className="space-y-2 min-w-0 flex-1">
                    <div className="inline-flex items-center gap-1.5 rounded-full bg-rose-500/10 border border-rose-500/20 px-2.5 py-0.5 text-[10px] font-black uppercase tracking-wider text-rose-600 dark:text-rose-400">
                        <Lock className="h-3 w-3" />
                        HTTP 403 · Server-Enforced Access Boundary
                    </div>
                    <h2 className="text-xl font-black tracking-tight text-foreground">
                        {title || "Restricted for Your Active Role"}
                    </h2>
                    <p className="text-sm text-muted-foreground leading-relaxed">
                        You are currently operating as{" "}
                        <span className="font-bold text-foreground">
                            {accessContext.activeProfile.displayName} ({def?.label || accessContext.activeRole})
                        </span>
                        . This workspace requires{" "}
                        <span className="font-bold text-foreground">{capLabels.join(" or ")}</span>, which is
                        blocked by policy on both the UI and API layers.
                    </p>
                </div>
            </div>

            {def?.explicitDenials?.length > 0 && (
                <div className="mt-5 rounded-2xl border border-border/70 bg-muted/40 p-4 space-y-1.5">
                    <p className="text-[11px] font-black uppercase tracking-wider text-muted-foreground">
                        Active Role Security Boundaries
                    </p>
                    <ul className="space-y-1 text-xs text-muted-foreground list-disc pl-4">
                        {def.explicitDenials.map((d, i) => (
                            <li key={i}>{d}</li>
                        ))}
                    </ul>
                </div>
            )}

            <div className="mt-6 flex flex-wrap items-center gap-3">
                <button
                    type="button"
                    onClick={() => router.push(accessContext.activeProfile.defaultHref || "/client-dashboard")}
                    className="inline-flex items-center gap-2 rounded-xl bg-primary text-primary-foreground px-4 py-2.5 text-xs font-black hover:opacity-90 transition-opacity cursor-pointer"
                >
                    Go to My Authorized Workspace
                    <ArrowRight className="h-3.5 w-3.5" />
                </button>
                {accessContext.isSimulated && (
                    <button
                        type="button"
                        onClick={async () => {
                            const href = await resetToPrimaryRole()
                            router.push(href || "/dashboard/access-matrix")
                            router.refresh()
                        }}
                        className="inline-flex items-center gap-2 rounded-xl border border-border bg-background hover:bg-muted px-4 py-2.5 text-xs font-bold text-foreground transition-colors cursor-pointer"
                    >
                        <RotateCcw className="h-3.5 w-3.5" />
                        Return to Bank Superadmin
                    </button>
                )}
            </div>
        </div>
    )
}
