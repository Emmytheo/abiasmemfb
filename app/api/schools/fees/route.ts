import { NextRequest, NextResponse } from "next/server"
import {
    assertSchoolEntityScope,
    requireCapability,
} from "@/lib/auth/access-engine"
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
    const ctx = await requireCapability(req, "parent.fees.pay")
    if (ctx instanceof NextResponse) return ctx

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
            actorUserId: ctx.effectiveOwnerUserId,
            actorEmail: ctx.realEmail,
            isAdmin: ctx.isEffectiveBankStaff,
            ipAddress: ctx.ipAddress,
        })

        return NextResponse.json({ success: true, receipt })
    } catch (err: any) {
        const status = err.message?.startsWith("Forbidden") ? 403 : 400
        console.error("[POST /api/schools/fees]", err)
        return NextResponse.json({ error: err.message || "School fee payment failed." }, { status })
    }
}

/**
 * PUT /api/schools/fees -> Create a fee schedule item OR generate termly invoices for a school
 */
export async function PUT(req: NextRequest) {
    try {
        const body = await req.json().catch(() => ({}))
        const action = body.action || "create_item"
        const requiredCap = action === "generate_invoices" ? "school.invoices.generate" : "school.fees.manage"

        const ctx = await requireCapability(req, requiredCap)
        if (ctx instanceof NextResponse) return ctx

        const schoolId = Number(body.school_id || body.schoolId || ctx.effectiveSchoolId)
        if (!schoolId) return NextResponse.json({ error: "school_id is required." }, { status: 400 })
        const scopeErr = assertSchoolEntityScope(ctx, schoolId)
        if (scopeErr) return scopeErr

        if (action === "generate_invoices") {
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
            schoolId,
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
