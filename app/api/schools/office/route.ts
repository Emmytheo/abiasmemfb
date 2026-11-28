import { NextRequest, NextResponse } from "next/server"
import { requireAuthenticatedUser } from "@/lib/auth/server-guard"
import { queryBankSuite } from "@/lib/banking/db-pool"
import { ensureSchoolManagerTables } from "@/lib/banking/school-manager-schema"
import {
    createSchoolFeeItem,
    generateTermInvoicesForSchool,
} from "@/lib/banking/school-manager-engine"
import {
    getSchoolOfficeSnapshot,
    resolveUserSchoolPersonas,
} from "@/lib/banking/school-persona-server"

export const dynamic = "force-dynamic"

export async function GET(req: NextRequest) {
    const auth = await requireAuthenticatedUser(req)
    if (auth instanceof NextResponse) return auth

    try {
        const sidParam = req.nextUrl.searchParams.get("school_id")
        const snapshot = await getSchoolOfficeSnapshot({
            auth,
            requestedSchoolId: sidParam ? Number(sidParam) : undefined,
        })
        return NextResponse.json({ success: true, ...snapshot })
    } catch (err: any) {
        const status = err.message?.startsWith("Forbidden") ? 403 : 500
        return NextResponse.json({ error: err.message || "Failed to load School Office portal." }, { status })
    }
}

/**
 * POST /api/schools/office -> Executes authorized School Office desk actions
 * (Welfare/Feeding Note, Bursar Fee Item & Invoice Generation, Principal Shop Approval/Suspend).
 */
export async function POST(req: NextRequest) {
    const auth = await requireAuthenticatedUser(req)
    if (auth instanceof NextResponse) return auth

    try {
        await ensureSchoolManagerTables()
        const { activePersona, personas } = await resolveUserSchoolPersonas(auth)
        const allowedOfficeRoles = ["bank_superadmin", "bank_staff", "school_principal", "school_bursar", "school_registrar", "school_welfare"]
        if (!auth.isAdmin && !personas.some((p) => allowedOfficeRoles.includes(p.officeRole))) {
            return NextResponse.json({ error: "Forbidden: School Office role required." }, { status: 403 })
        }

        const body = await req.json().catch(() => ({}))
        const action = String(body.action || "")

        if (action === "add_welfare_note") {
            const schoolId = Number(body.school_id)
            const studentId = Number(body.student_id)
            const message = String(body.message || "").trim()
            if (!schoolId || !studentId || !message) {
                return NextResponse.json({ error: "school_id, student_id, and message are required." }, { status: 400 })
            }
            const ins = await queryBankSuite(
                `INSERT INTO public.bs_student_welfare_notes (
                    school_id, student_id, note_type, severity, message, recorded_by_name, recorded_by_role
                 ) VALUES ($1,$2,$3,$4,$5,$6,$7) RETURNING *`,
                [
                    schoolId,
                    studentId,
                    body.note_type || "feeding",
                    body.severity || "info",
                    message,
                    activePersona?.displayName || auth.fullName,
                    activePersona?.officeRole || "school_welfare",
                ]
            )
            return NextResponse.json({ success: true, note: ins.rows[0] }, { status: 201 })
        }

        if (action === "create_fee_item") {
            const item = await createSchoolFeeItem({
                schoolId: Number(body.school_id),
                title: body.title,
                category: body.category || "tuition",
                classLevel: body.class_level || "All Classes",
                amountKobo: Math.round(Number(body.amount_naira || 0) * 100),
                isMandatory: body.is_mandatory !== false,
            })
            return NextResponse.json({ success: true, feeItem: item }, { status: 201 })
        }

        if (action === "generate_invoices") {
            const res = await generateTermInvoicesForSchool({
                schoolId: Number(body.school_id),
                includeOptional: Boolean(body.include_optional),
            })
            return NextResponse.json({ success: true, ...res })
        }

        if (action === "toggle_shop_status") {
            const shopId = Number(body.shop_id)
            const status = body.status === "suspended" ? "suspended" : "active"
            const up = await queryBankSuite(
                `UPDATE public.bs_school_shops SET status = $1, updated_at = NOW() WHERE id = $2 RETURNING *`,
                [status, shopId]
            )
            return NextResponse.json({ success: true, shop: up.rows[0] })
        }

        return NextResponse.json({ error: `Unsupported school office action "${action}".` }, { status: 400 })
    } catch (err: any) {
        return NextResponse.json({ error: err.message || "School Office operation failed." }, { status: 400 })
    }
}
