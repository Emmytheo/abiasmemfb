import { NextRequest, NextResponse } from "next/server"
import { requireCapability } from "@/lib/auth/access-engine"
import { queryBankSuite } from "@/lib/banking/db-pool"
import {
    getAdminSchoolManagerSnapshot,
    registerSchool,
} from "@/lib/banking/school-manager-engine"

export const dynamic = "force-dynamic"

export async function GET(req: NextRequest) {
    const ctx = await requireCapability(req, "school.console.view")
    if (ctx instanceof NextResponse) return ctx

    try {
        const [snapshot, memRes] = await Promise.all([
            getAdminSchoolManagerSnapshot(),
            queryBankSuite(`
                SELECT m.*, sc.name AS school_name, sc.code AS school_code,
                       sh.name AS shop_name,
                       CONCAT(st.first_name, ' ', st.last_name) AS student_name
                FROM public.bs_school_memberships m
                LEFT JOIN public.bs_schools sc ON sc.id = m.school_id
                LEFT JOIN public.bs_school_shops sh ON sh.id = m.shop_id
                LEFT JOIN public.bs_school_students st ON st.id = m.student_id
                ORDER BY m.id ASC
            `),
        ])
        return NextResponse.json({ success: true, ...snapshot, memberships: memRes.rows })
    } catch (err: any) {
        console.error("[GET /api/schools]", err)
        return NextResponse.json({ error: err.message || "Failed to load School Manager data." }, { status: 500 })
    }
}

export async function POST(req: NextRequest) {
    const ctx = await requireCapability(req, "school.register")
    if (ctx instanceof NextResponse) return ctx
    const auth = ctx.auth

    try {
        const body = await req.json().catch(() => ({}))
        const school = await registerSchool({
            name: body.name,
            code: body.code,
            motto: body.motto,
            address: body.address,
            contactEmail: body.contact_email || body.contactEmail,
            contactPhone: body.contact_phone || body.contactPhone,
            logoAccent: body.logo_accent || body.logoAccent,
            posCommissionBps: body.pos_commission_bps !== undefined ? Number(body.pos_commission_bps) : 50,
            currentTerm: body.current_term || body.currentTerm,
            academicSession: body.academic_session || body.academicSession,
            actorId: auth.userId,
            actorEmail: auth.email,
            ipAddress: auth.ipAddress,
        })
        return NextResponse.json({ success: true, school }, { status: 201 })
    } catch (err: any) {
        console.error("[POST /api/schools]", err)
        return NextResponse.json({ error: err.message || "Failed to register school." }, { status: 400 })
    }
}
