import { NextRequest, NextResponse } from "next/server"
import {
    ACTIVE_ACCESS_PROFILE_COOKIE,
    LEGACY_SCHOOL_PERSONA_COOKIE,
    resolveEffectiveAccess,
} from "@/lib/auth/access-engine"
import { writeBankAuditLog } from "@/lib/banking/ledger-engine"

export const dynamic = "force-dynamic"

/**
 * GET /api/access/context
 * Returns the authenticated caller's live, DB-backed Effective Access Context:
 * - activeProfile, activeRole, capabilities, entity scope boundaries
 * - profiles (ONLY genuinely owned memberships for standard users; full 21-persona catalog for Bank Superadmins)
 */
export async function GET(req: NextRequest) {
    try {
        const ctx = await resolveEffectiveAccess(req, { allowStudentSession: true })
        if (!ctx) {
            return NextResponse.json({ error: "Unauthorized", code: "UNAUTHENTICATED" }, { status: 401 })
        }

        return NextResponse.json({
            success: true,
            realUser: {
                userId: ctx.realUserId,
                email: ctx.realEmail,
                fullName: ctx.realFullName,
                isRealSuperadmin: ctx.isRealSuperadmin,
                isRealBankStaff: ctx.isRealBankStaff,
                isStudentSessionOnly: ctx.isStudentSessionOnly,
            },
            activeProfile: ctx.activeProfile,
            activeRole: ctx.activeRole,
            capabilities: ctx.capabilities,
            isSimulated: ctx.isSimulated,
            isDelegated: ctx.isDelegated,
            isEffectiveSuperadmin: ctx.isEffectiveSuperadmin,
            isEffectiveBankStaff: ctx.isEffectiveBankStaff,
            effectiveScope: {
                ownerUserId: ctx.effectiveOwnerUserId,
                schoolId: ctx.effectiveSchoolId,
                shopId: ctx.effectiveShopId,
                studentId: ctx.effectiveStudentId,
                merchantId: ctx.effectiveMerchantId,
            },
            profiles: ctx.profiles,
        })
    } catch (err: any) {
        console.error("[GET /api/access/context]", err)
        return NextResponse.json(
            { error: err?.message || "Failed to resolve access context." },
            { status: 500 }
        )
    }
}

/**
 * POST /api/access/context
 * Switches the caller's active profile (validated strictly against ctx.profiles!)
 * OR resets back to the user's primary real role (action: "reset").
 */
export async function POST(req: NextRequest) {
    try {
        const ctx = await resolveEffectiveAccess(req, { allowStudentSession: false })
        if (!ctx) {
            return NextResponse.json({ error: "Unauthorized" }, { status: 401 })
        }

        const body = await req.json().catch(() => ({}))
        const action = String(body.action || "switch")

        if (action === "reset") {
            const primary = ctx.profiles.find((p) => !p.isSimulated) || ctx.profiles[0]
            const res = NextResponse.json({
                success: true,
                reset: true,
                activeProfile: primary,
            })
            res.cookies.delete(ACTIVE_ACCESS_PROFILE_COOKIE)
            res.cookies.delete(LEGACY_SCHOOL_PERSONA_COOKIE)
            return res
        }

        const profileKey = String(body.profile_key || body.profileKey || "").trim()
        if (!profileKey) {
            return NextResponse.json({ error: "profile_key is required." }, { status: 400 })
        }

        const target =
            ctx.profiles.find((p) => p.profileKey === profileKey) ||
            ctx.profiles.find((p) => p.schoolPersonaKey === profileKey)

        if (!target) {
            return NextResponse.json(
                {
                    error: "Forbidden: You do not hold membership or authority to activate that role profile.",
                    code: "PROFILE_SWITCH_DENIED",
                },
                { status: 403 }
            )
        }

        await writeBankAuditLog({
            actorId: ctx.realUserId,
            actorEmail: ctx.realEmail,
            actorRole: target.personaRole,
            action: target.isSimulated ? "access.persona.simulated" : "access.persona.switched",
            entityType: "access_profile",
            entityId: target.profileKey,
            ipAddress: ctx.ipAddress,
            metadata: {
                fromProfile: ctx.activeProfile.profileKey,
                toProfile: target.profileKey,
                toRole: target.personaRole,
                isSimulated: target.isSimulated,
            },
        }).catch(() => {})

        const res = NextResponse.json({
            success: true,
            activeProfile: target,
            defaultHref: target.defaultHref,
        })

        res.cookies.set(ACTIVE_ACCESS_PROFILE_COOKIE, target.profileKey, {
            path: "/",
            maxAge: 60 * 60 * 24 * 14,
            sameSite: "lax",
        })

        if (target.schoolPersonaKey) {
            res.cookies.set(LEGACY_SCHOOL_PERSONA_COOKIE, target.schoolPersonaKey, {
                path: "/",
                maxAge: 60 * 60 * 24 * 14,
                sameSite: "lax",
            })
        } else {
            res.cookies.delete(LEGACY_SCHOOL_PERSONA_COOKIE)
        }

        return res
    } catch (err: any) {
        console.error("[POST /api/access/context]", err)
        return NextResponse.json(
            { error: err?.message || "Failed to switch access profile." },
            { status: 400 }
        )
    }
}
