import crypto from "crypto"
import { NextRequest, NextResponse } from "next/server"
import { requireAuthenticatedUser } from "@/lib/auth/server-guard"
import { queryBankSuite } from "@/lib/banking/db-pool"
import { ensureSchoolManagerTables } from "@/lib/banking/school-manager-schema"
import {
    ROLE_META,
    SCHOOL_PERSONA_COOKIE,
    resolveUserSchoolPersonas,
    type SchoolOfficeRole,
} from "@/lib/banking/school-persona-server"
import {
    ACTIVE_ACCESS_PROFILE_COOKIE,
    assertSchoolEntityScope,
    requireCapability,
    resolveEffectiveAccess,
} from "@/lib/auth/access-engine"

export const dynamic = "force-dynamic"

export async function GET(req: NextRequest) {
    const ctx = await resolveEffectiveAccess(req, { allowStudentSession: true })
    if (!ctx) {
        return NextResponse.json({ error: "Unauthorized" }, { status: 401 })
    }

    try {
        // Standalone student kiosk session only sees itself
        if (ctx.isStudentSessionOnly) {
            return NextResponse.json({
                success: true,
                isAdmin: false,
                activePersona: {
                    id: 0,
                    personaKey: ctx.activeProfile.profileKey,
                    userId: null,
                    displayName: ctx.activeProfile.displayName,
                    email: null,
                    phone: null,
                    officeRole: "student",
                    officeTitle: ctx.activeProfile.roleTitle,
                    schoolId: ctx.effectiveSchoolId,
                    schoolName: ctx.activeProfile.schoolName,
                    schoolCode: ctx.activeProfile.schoolCode,
                    shopId: null,
                    shopName: null,
                    studentId: ctx.effectiveStudentId,
                    studentName: ctx.activeProfile.displayName,
                    permissions: ctx.capabilities,
                    portalHref: "/student-portal",
                    groupLabel: "Families & Students",
                    status: "active",
                    isSimulated: false,
                },
                personas: [],
            })
        }

        const result = await resolveUserSchoolPersonas({
            ...ctx.auth,
            isAdmin: ctx.isRealSuperadmin,
        })
        return NextResponse.json({
            success: true,
            isAdmin: ctx.isRealSuperadmin,
            activeAccessRole: ctx.activeRole,
            isSimulated: ctx.isSimulated,
            ...result,
        })
    } catch (err: any) {
        return NextResponse.json({ error: err.message || "Failed to load stakeholder profiles." }, { status: 500 })
    }
}

/**
 * POST /api/schools/personas -> Switches active School Ecosystem Persona AND syncs unified bs_active_access_profile cookie!
 */
export async function POST(req: NextRequest) {
    const auth = await requireAuthenticatedUser(req)
    if (auth instanceof NextResponse) return auth

    try {
        const body = await req.json().catch(() => ({}))
        const personaKey = String(body.persona_key || body.personaKey || "").trim()
        if (!personaKey) {
            return NextResponse.json({ error: "persona_key is required." }, { status: 400 })
        }

        const { personas } = await resolveUserSchoolPersonas(auth)
        const target = personas.find((p) => p.personaKey === personaKey)
        if (!target) {
            return NextResponse.json(
                { error: "Forbidden: You are not authorized to switch into that stakeholder profile." },
                { status: 403 }
            )
        }

        // Sync both legacy school persona cookie AND the unified RBAC active profile cookie!
        const unifiedKey =
            target.officeRole === "bank_superadmin"
                ? "bank_superadmin:self"
                : target.personaKey.startsWith("self-parent:")
                  ? `parent:self:${auth.userId}`
                  : `school:${target.personaKey}`

        const res = NextResponse.json({ success: true, activePersona: target, unifiedProfileKey: unifiedKey })
        res.cookies.set(SCHOOL_PERSONA_COOKIE, target.personaKey, {
            path: "/",
            maxAge: 60 * 60 * 24 * 14,
            sameSite: "lax",
        })
        res.cookies.set(ACTIVE_ACCESS_PROFILE_COOKIE, unifiedKey, {
            path: "/",
            maxAge: 60 * 60 * 24 * 14,
            sameSite: "lax",
        })
        return res
    } catch (err: any) {
        return NextResponse.json({ error: err.message || "Failed to switch persona." }, { status: 400 })
    }
}

/**
 * PUT /api/schools/personas -> Creates or updates a stakeholder office membership
 * Strictly requires `school.staff.manage` or `shop.staff.manage`!
 */
export async function PUT(req: NextRequest) {
    const ctx = await requireCapability(req, ["school.staff.manage", "shop.staff.manage"])
    if (ctx instanceof NextResponse) return ctx

    try {
        await ensureSchoolManagerTables()
        const body = await req.json().catch(() => ({}))
        const targetSchoolId = body.school_id ? Number(body.school_id) : ctx.effectiveSchoolId

        const scopeErr = assertSchoolEntityScope(ctx, targetSchoolId)
        if (scopeErr) return scopeErr

        // Shop Owners can ONLY assign cashiers/staff to THEIR OWN shop!
        if (ctx.activeRole === "shop_owner") {
            const targetShopId = Number(body.shop_id || ctx.effectiveShopId)
            if (ctx.effectiveShopId && targetShopId !== ctx.effectiveShopId) {
                return NextResponse.json({ error: "Forbidden: You can only manage staff for your own campus shop." }, { status: 403 })
            }
            if (body.office_role && !["shop_cashier", "shop_owner"].includes(String(body.office_role))) {
                return NextResponse.json({ error: "Forbidden: Shop Owners can only assign Shop Cashiers." }, { status: 403 })
            }
        }

        if (body.action === "toggle_status" && body.membership_id) {
            const existing = await queryBankSuite(`SELECT school_id, shop_id FROM public.bs_school_memberships WHERE id = $1 LIMIT 1`, [Number(body.membership_id)])
            const row = existing.rows[0]
            if (!row) return NextResponse.json({ error: "Membership not found." }, { status: 404 })
            const sErr = assertSchoolEntityScope(ctx, row.school_id)
            if (sErr) return sErr

            const nextStatus = body.status === "suspended" ? "suspended" : "active"
            const up = await queryBankSuite(
                `UPDATE public.bs_school_memberships SET status = $1, updated_at = NOW() WHERE id = $2 RETURNING *`,
                [nextStatus, Number(body.membership_id)]
            )
            return NextResponse.json({ success: true, membership: up.rows[0] })
        }

        const officeRole = String(body.office_role || "school_bursar") as SchoolOfficeRole
        const meta = ROLE_META[officeRole]
        if (!meta) return NextResponse.json({ error: "Invalid office_role." }, { status: 400 })
        const displayName = String(body.display_name || "").trim()
        if (!displayName) return NextResponse.json({ error: "display_name is required." }, { status: 400 })

        const personaKey =
            String(body.persona_key || "").trim() ||
            `${officeRole}_${crypto.randomBytes(3).toString("hex")}`

        const inserted = await queryBankSuite(
            `INSERT INTO public.bs_school_memberships (
                persona_key, user_id, display_name, email, phone, office_role, office_title,
                school_id, shop_id, student_id, permissions, is_demo_persona, status
             ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11::jsonb,FALSE,'active')
             RETURNING *`,
            [
                personaKey,
                body.user_id || null,
                displayName,
                body.email || null,
                body.phone || null,
                officeRole,
                body.office_title?.trim() || meta.label,
                targetSchoolId || null,
                body.shop_id ? Number(body.shop_id) : ctx.activeRole === "shop_owner" ? ctx.effectiveShopId : null,
                body.student_id ? Number(body.student_id) : null,
                JSON.stringify(meta.defaultPermissions),
            ]
        )

        return NextResponse.json({ success: true, membership: inserted.rows[0] }, { status: 201 })
    } catch (err: any) {
        return NextResponse.json({ error: err.message || "Failed to save office membership." }, { status: 400 })
    }
}
