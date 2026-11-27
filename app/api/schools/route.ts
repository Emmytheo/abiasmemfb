import { NextRequest, NextResponse } from "next/server"
import { requireAdminUser } from "@/lib/auth/server-guard"
import {
    getAdminSchoolManagerSnapshot,
    registerSchool,
} from "@/lib/banking/school-manager-engine"

export const dynamic = "force-dynamic"

export async function GET(req: NextRequest) {
    const auth = await requireAdminUser(req)
    if (auth instanceof NextResponse) return auth

    try {
        const snapshot = await getAdminSchoolManagerSnapshot()
        return NextResponse.json({ success: true, ...snapshot })
    } catch (err: any) {
        console.error("[GET /api/schools]", err)
        return NextResponse.json({ error: err.message || "Failed to load School Manager data." }, { status: 500 })
    }
}

export async function POST(req: NextRequest) {
    const auth = await requireAdminUser(req)
    if (auth instanceof NextResponse) return auth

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
