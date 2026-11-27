import { NextRequest, NextResponse } from "next/server"
import { requireAdminUser, requireAuthenticatedUser } from "@/lib/auth/server-guard"
import {
    createSchoolFeeItem,
    generateTermInvoicesForSchool,
    paySchoolFeeInvoice,
} from "@/lib/banking/school-manager-engine"

export const dynamic = "force-dynamic"

/**
 * POST /api/schools/fees -> Pay a student's School Fee & Dues Invoice (full or installment)
 */
export async function POST(req: NextRequest) {
    const auth = await requireAuthenticatedUser(req)
    if (auth instanceof NextResponse) return auth

    try {
        const body = await req.json().catch(() => ({}))
        const invoiceId = Number(body.invoice_id || body.invoiceId)
        if (!invoiceId) return NextResponse.json({ error: "invoice_id is required." }, { status: 400 })

        const amountKobo =
            body.amount_naira !== undefined && Number(body.amount_naira) > 0
                ? Math.round(Number(body.amount_naira) * 100)
                : body.amount_kobo !== undefined && Number(body.amount_kobo) > 0
                  ? Math.round(Number(body.amount_kobo))
                  : undefined

        const receipt = await paySchoolFeeInvoice({
            invoiceId,
            sourceAccountId: body.source_account_id ? Number(body.source_account_id) : undefined,
            amountKobo,
            actorUserId: auth.userId,
            actorEmail: auth.email,
            isAdmin: auth.isAdmin,
            ipAddress: auth.ipAddress,
        })

        return NextResponse.json({ success: true, receipt })
    } catch (err: any) {
        console.error("[POST /api/schools/fees]", err)
        return NextResponse.json({ error: err.message || "School fee payment failed." }, { status: 400 })
    }
}

/**
 * PUT /api/schools/fees -> Admin: create a fee schedule item OR generate termly invoices for a school
 */
export async function PUT(req: NextRequest) {
    const auth = await requireAdminUser(req)
    if (auth instanceof NextResponse) return auth

    try {
        const body = await req.json().catch(() => ({}))
        const action = body.action || "create_item"

        if (action === "generate_invoices") {
            const schoolId = Number(body.school_id || body.schoolId)
            if (!schoolId) return NextResponse.json({ error: "school_id is required." }, { status: 400 })
            const result = await generateTermInvoicesForSchool({
                schoolId,
                studentId: body.student_id ? Number(body.student_id) : undefined,
                includeOptional: Boolean(body.include_optional),
                term: body.term,
                academicSession: body.academic_session,
            })
            return NextResponse.json({ success: true, ...result })
        }

        const item = await createSchoolFeeItem({
            schoolId: Number(body.school_id || body.schoolId),
            title: body.title,
            category: body.category || "tuition",
            classLevel: body.class_level || "All Classes",
            term: body.term,
            academicSession: body.academic_session,
            amountKobo: Math.round(Number(body.amount_naira || 0) * 100) || Number(body.amount_kobo || 0),
            isMandatory: body.is_mandatory !== false,
            dueDate: body.due_date,
        })
        return NextResponse.json({ success: true, feeItem: item }, { status: 201 })
    } catch (err: any) {
        console.error("[PUT /api/schools/fees]", err)
        return NextResponse.json({ error: err.message || "Failed to update school fees." }, { status: 400 })
    }
}
