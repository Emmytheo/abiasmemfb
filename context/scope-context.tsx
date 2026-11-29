"use client"

import React, { createContext, useContext, useState, useEffect, useCallback, useMemo } from "react"
import {
    User,
    Building2,
    Users,
    Globe,
    ShieldAlert,
    GraduationCap,
    Store,
    CreditCard,
    Briefcase,
    ShieldCheck,
    Landmark,
} from "lucide-react"
import type { CapabilityKey, PersonaRole, PersonaTier } from "@/lib/auth/access-matrix"

export type ScopeType =
    | "personal"
    | "business"
    | "coop"
    | "school_office"
    | "campus_vendor"
    | "student"
    | "global"
    | "branch"
    | "support"

export type ScopeId = string

export interface ClientAccessProfile {
    profileKey: string
    source: string
    personaRole: PersonaRole
    tier: PersonaTier
    scopeType: ScopeType
    displayName: string
    roleTitle: string
    email: string | null
    ownerUserId: string | null
    merchantId: number | null
    merchantName: string | null
    schoolId: number | null
    schoolName: string | null
    schoolCode: string | null
    shopId: number | null
    shopName: string | null
    studentId: number | null
    studentName: string | null
    scopeLabel: string
    defaultHref: string
    capabilities: CapabilityKey[]
    isBankStaff: boolean
    isSimulated: boolean
    isDelegated: boolean
    schoolPersonaKey?: string | null
}

export interface ClientAccessContext {
    realUser: {
        userId: string
        email: string
        fullName: string
        isRealSuperadmin: boolean
        isRealBankStaff: boolean
        isStudentSessionOnly: boolean
    }
    activeProfile: ClientAccessProfile
    activeRole: PersonaRole
    capabilities: CapabilityKey[]
    isSimulated: boolean
    isDelegated: boolean
    isEffectiveSuperadmin: boolean
    isEffectiveBankStaff: boolean
    effectiveScope: {
        ownerUserId: string
        schoolId: number | null
        shopId: number | null
        studentId: number | null
        merchantId: number | null
    }
    profiles: ClientAccessProfile[]
}

export interface Scope {
    id: ScopeId
    type: ScopeType
    name: string
    description: string
    icon: any
    role?: PersonaRole
    tier?: PersonaTier
    defaultHref?: string
    isSimulated?: boolean
    isDelegated?: boolean
    isBankStaff?: boolean
    profileKey?: string
    capabilityCount?: number
}

function getIconForRole(role: PersonaRole, scopeType: ScopeType) {
    if (role === "bank_superadmin") return Globe
    if (role === "bank_branch_ops") return Building2
    if (role === "bank_teller") return Landmark
    if (role === "bank_relationship_officer") return Briefcase
    if (role === "bank_auditor") return ShieldAlert
    if (role === "coop_admin") return Users
    if (role === "agency_agent") return Landmark
    if (role.startsWith("business_")) return Building2
    if (role === "parent") return GraduationCap
    if (role.startsWith("school_")) return ShieldCheck
    if (role.startsWith("shop_")) return Store
    if (role === "student") return CreditCard
    if (scopeType === "global") return Globe
    if (scopeType === "business") return Building2
    return User
}

const FALLBACK_CLIENT_SCOPE: Scope = {
    id: "personal",
    type: "personal",
    name: "Personal Banking",
    description: "Loading access profile...",
    icon: User,
    role: "retail_customer",
    defaultHref: "/client-dashboard",
}

const FALLBACK_ADMIN_SCOPE: Scope = {
    id: "bank_superadmin:self",
    type: "global",
    name: "Bank HQ Console",
    description: "Loading role context...",
    icon: Globe,
    role: "bank_superadmin",
    defaultHref: "/dashboard",
}

interface ScopeContextType {
    activeScopeId: ScopeId
    activeScope: Scope
    setScopeId: (id: ScopeId) => void
    scopes: Scope[]
    isLoadingScopes: boolean
    refreshScopes: () => Promise<void>
    accessContext: ClientAccessContext | null
    hasCapability: (cap: CapabilityKey) => boolean
    hasAnyCapability: (caps: CapabilityKey[]) => boolean
    switchProfile: (profileKey: string) => Promise<{ ok: boolean; defaultHref?: string; error?: string }>
    resetToPrimaryRole: () => Promise<string | undefined>
}

const ScopeContext = createContext<ScopeContextType | undefined>(undefined)

export function ScopeProvider({
    children,
    role = "client",
}: {
    children: React.ReactNode
    role?: "client" | "admin"
}) {
    const fallbackScope = role === "admin" ? FALLBACK_ADMIN_SCOPE : FALLBACK_CLIENT_SCOPE

    const [accessContext, setAccessContext] = useState<ClientAccessContext | null>(null)
    const [scopes, setScopes] = useState<Scope[]>([fallbackScope])
    const [activeScopeId, setActiveScopeId] = useState<ScopeId>(fallbackScope.id)
    const [isLoadingScopes, setIsLoadingScopes] = useState(true)

    const loadAccessContext = useCallback(async () => {
        setIsLoadingScopes(true)
        try {
            const res = await fetch("/api/access/context", { cache: "no-store" })
            if (!res.ok) {
                setAccessContext(null)
                setScopes([fallbackScope])
                setActiveScopeId(fallbackScope.id)
                return
            }
            const data = (await res.json()) as ClientAccessContext & { success?: boolean }
            if (!data.activeProfile || !Array.isArray(data.profiles)) return

            setAccessContext(data)

            const mapped: Scope[] = data.profiles.map((p) => ({
                id: p.profileKey,
                profileKey: p.profileKey,
                type: p.scopeType,
                name: p.isSimulated ? `${p.roleTitle}` : p.roleTitle,
                description: p.scopeLabel || p.displayName,
                icon: getIconForRole(p.personaRole, p.scopeType),
                role: p.personaRole,
                tier: p.tier,
                defaultHref: p.defaultHref,
                isSimulated: p.isSimulated,
                isDelegated: p.isDelegated,
                isBankStaff: p.isBankStaff,
                capabilityCount: p.capabilities.length,
            }))

            setScopes(mapped.length > 0 ? mapped : [fallbackScope])
            setActiveScopeId(data.activeProfile.profileKey)
        } catch {
            // Keep safe fallback if network hiccups
        } finally {
            setIsLoadingScopes(false)
        }
    }, [fallbackScope])

    useEffect(() => {
        loadAccessContext()
    }, [loadAccessContext])

    const capabilitySet = useMemo(() => {
        if (!accessContext) return null
        return new Set<CapabilityKey>(accessContext.capabilities)
    }, [accessContext])

    const hasCapability = useCallback(
        (cap: CapabilityKey): boolean => {
            if (!capabilitySet) return false
            return capabilitySet.has(cap)
        },
        [capabilitySet]
    )

    const hasAnyCapability = useCallback(
        (caps: CapabilityKey[]): boolean => {
            if (!capabilitySet) return false
            return caps.some((c) => capabilitySet.has(c))
        },
        [capabilitySet]
    )

    const switchProfile = useCallback(
        async (profileKey: string) => {
            try {
                const res = await fetch("/api/access/context", {
                    method: "POST",
                    headers: { "Content-Type": "application/json" },
                    body: JSON.stringify({ profile_key: profileKey }),
                })
                const data = await res.json().catch(() => ({}))
                if (!res.ok) {
                    return { ok: false, error: data.error || "Switch denied" }
                }
                await loadAccessContext()
                return { ok: true, defaultHref: data.defaultHref || data.activeProfile?.defaultHref }
            } catch (err: any) {
                return { ok: false, error: err?.message || "Failed to switch profile" }
            }
        },
        [loadAccessContext]
    )

    const resetToPrimaryRole = useCallback(async () => {
        try {
            const res = await fetch("/api/access/context", {
                method: "POST",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({ action: "reset" }),
            })
            const data = await res.json().catch(() => ({}))
            await loadAccessContext()
            return data.activeProfile?.defaultHref || "/dashboard"
        } catch {
            return "/dashboard"
        }
    }, [loadAccessContext])

    const setScopeId = useCallback(
        (id: ScopeId) => {
            setActiveScopeId(id)
            void switchProfile(id)
        },
        [switchProfile]
    )

    const activeScope =
        scopes.find((s) => s.id === activeScopeId) ||
        scopes[0] ||
        fallbackScope

    return (
        <ScopeContext.Provider
            value={{
                activeScopeId,
                activeScope,
                setScopeId,
                scopes,
                isLoadingScopes,
                refreshScopes: loadAccessContext,
                accessContext,
                hasCapability,
                hasAnyCapability,
                switchProfile,
                resetToPrimaryRole,
            }}
        >
            {children}
        </ScopeContext.Provider>
    )
}

export function useScope() {
    const context = useContext(ScopeContext)
    if (!context) {
        throw new Error("useScope must be used within a ScopeProvider")
    }
    return context
}
