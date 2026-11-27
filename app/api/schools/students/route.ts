import { NextRequest, NextResponse } from "next/server"
import { requireAuthenticatedUser } from "@/lib/auth/server-guard"
import {
    enrollStudentWithPocketAccount,
    updateStudentControls,
} from "@/lib/banking/school-manager-engine"

export const dynamic = "force-dynamic"

export async function POST(req: NextRequest) {
    const auth = await requireAuthenticatedUser(req)
    if (auth instanceof NextResponse) return auth

    try {
        const body = await req.json().catch(() => ({}))
        const result = await enrollStudentWithPocketAccount({
            schoolId: Number(body.school_id || body.schoolId),
            firstName: body.first_name || body.firstName,
            lastName: body.last_name || body.lastName,
            classGrade: body.class_grade || body.classGrade,
            houseGroup: body.house_group || body.houseGroup,
            admissionNumber: body.admission_number || body.admissionNumber,
            parentMainAccountId: Number(body.parent_main_account_id || body.parentMainAccountId),
            parentName: body.parent_name || body.parentName,
            parentEmail: body.parent_email || body.parentEmail,
            parentPhone: body.parent_phone || body.parentPhone,
            dailySpendLimitKobo:
                body.daily_spend_limit_naira !== undefined
                    ? Math.round(Number(body.daily_spend_limit_naira) * 100)
                    : body.daily_spend_limit_kobo !== undefined
                      ? Number(body.daily_spend_limit_kobo)
                      : undefined,
            perTxLimitKobo:
                body.per_tx_limit_naira !== undefined
                    ? Math.round(Number(body.per_tx_limit_naira) * 100)
                    : body.per_tx_limit_kobo !== undefined
                      ? Number(body.per_tx_limit_kobo)
                      : undefined,
            pinRequiredAboveKobo:
                body.pin_required_above_naira !== undefined
                    ? Math.round(Number(body.pin_required_above_naira) * 100)
                    : body.pin_required_above_kobo !== undefined
                      ? Number(body.pin_required_above_kobo)
                      : undefined,
            studentPin: body.student_pin || body.studentPin,
            allowedCategories: Array.isArray(body.allowed_categories) ? body.allowed_categories : undefined,
            autoAllowanceKobo:
                body.auto_allowance_naira !== undefined
                    ? Math.round(Number(body.auto_allowance_naira) * 100)
                    : undefined,
            autoAllowanceFrequency: body.auto_allowance_frequency || "none",
            credentialType: body.credential_type || "nfc_card",
            customTagUid: body.custom_tag_uid || body.tag_uid,
            initialFundingKobo:
                body.initial_funding_naira && Number(body.initial_funding_naira) > 0
                    ? Math.round(Number(body.initial_funding_naira) * 100)
                    : undefined,
            actorUserId: auth.userId,
            actorEmail: auth.email,
            isAdmin: auth.isAdmin,
            ipAddress: auth.ipAddress,
        })
        return NextResponse.json({ success: true, ...result }, { status: 201 })
    } catch (err: any) {
        console.error("[POST /api/schools/students]", err)
        return NextResponse.json({ error: err.message || "Failed to enroll student." }, { status: 400 })
    }
}

export async function PATCH(req: NextRequest) {
    const auth = await requireAuthenticatedUser(req)
    if (auth instanceof NextResponse) return auth

    try {
        const body = await req.json().catch(() => ({}))
        const studentId = Number(body.student_id || body.studentId)
        if (!studentId) return NextResponse.json({ error: "student_id is required." }, { status: 400 })

        const updated = await updateStudentControls({
            studentId,
            dailySpendLimitKobo:
                body.daily_spend_limit_naira !== undefined
                    ? Math.round(Number(body.daily_spend_limit_naira) * 100)
                    : body.daily_spend_limit_kobo !== undefined
                      ? Number(body.daily_spend_limit_kobo)
                      : undefined,
            perTxLimitKobo:
                body.per_tx_limit_naira !== undefined
                    ? Math.round(Number(body.per_tx_limit_naira) * 100)
                    : body.per_tx_limit_kobo !== undefined
                      ? Number(body.per_tx_limit_kobo)
                      : undefined,
            pinRequiredAboveKobo:
                body.pin_required_above_naira !== undefined
                    ? Math.round(Number(body.pin_required_above_naira) * 100)
                    : body.pin_required_above_kobo !== undefined
                      ? Number(body.pin_required_above_kobo)
                      : undefined,
            allowedCategories: Array.isArray(body.allowed_categories) ? body.allowed_categories : undefined,
            autoAllowanceKobo:
                body.auto_allowance_naira !== undefined
                    ? Math.round(Number(body.auto_allowance_naira) * 100)
                    : undefined,
            autoAllowanceFrequency: body.auto_allowance_frequency,
            isFrozen: body.is_frozen !== undefined ? Boolean(body.is_frozen) : undefined,
            newPin: body.new_pin || undefined,
            actorUserId: auth.userId,
            actorEmail: auth.email,
            isAdmin: auth.isAdmin,
            ipAddress: auth.ipAddress,
        })
        return NextResponse.json({ success: true, student: updated })
    } catch (err: any) {
        console.error("[PATCH /api/schools/students]", err)
        return NextResponse.json({ error: err.message || "Failed to update student controls." }, { status: 400 })
    }
}
