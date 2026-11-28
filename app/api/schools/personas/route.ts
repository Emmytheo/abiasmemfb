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

export const dynamic = "force-dynamic"

export async function GET(req: NextRequest) {
    const auth = await requireAuthenticatedUser(req)
    if (auth instanceof NextResponse) return auth

    try {
        const result = await resolveUserSchoolPersonas(auth)
        return NextResponse.json({
            success: true,
            isAdmin: auth.isAdmin,
            ...result,
        })
    } catch (err: any) {
        return NextResponse.json({ error: err.message || "Failed to load stakeholder profiles." }, { status: 500 })
    }
}

/**
 * POST /api/schools/personas -> Switches the user's active School Ecosystem Persona (persisted via cookie).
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

        const res = NextResponse.json({ success: true, activePersona: target })
        res.cookies.set(SCHOOL_PERSONA_COOKIE, target.personaKey, {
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
 * PUT /api/schools/personas -> Creates or updates a stakeholder office membership (Bank Admin or School Principal).
 */
export async function PUT(req: NextRequest) {
    const auth = await requireAuthenticatedUser(req)
    if (auth instanceof NextResponse) return auth

    try {
        await ensureSchoolManagerTables()
        const { personas } = await resolveUserSchoolPersonas(auth)
        const canManageStaff =
            auth.isAdmin || personas.some((p) => p.officeRole === "school_principal" || p.officeRole === "bank_superadmin")
        if (!canManageStaff) {
            return NextResponse.json({ error: "Forbidden: Bank Superadmin or School Principal role required." }, { status: 403 })
        }

        const body = await req.json().catch(() => ({}))
        if (body.action === "toggle_status" && body.membership_id) {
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
                body.school_id ? Number(body.school_id) : null,
                body.shop_id ? Number(body.shop_id) : null,
                body.student_id ? Number(body.student_id) : null,
                JSON.stringify(meta.defaultPermissions),
            ]
        )

        return NextResponse.json({ success: true, membership: inserted.rows[0] }, { status: 201 })
    } catch (err: any) {
        return NextResponse.json({ error: err.message || "Failed to save office membership." }, { status: 400 })
    }
}
