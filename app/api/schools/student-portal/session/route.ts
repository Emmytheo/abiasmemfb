import { NextRequest, NextResponse } from "next/server"
import { queryBankSuite } from "@/lib/banking/db-pool"
import { ensureSchoolManagerTables } from "@/lib/banking/school-manager-schema"
import { verifyTransactionPin, writeBankAuditLog } from "@/lib/banking/ledger-engine"
import {
    STUDENT_SESSION_COOKIE,
    signStudentSessionToken,
} from "@/lib/auth/access-engine"
import { extractClientIp } from "@/lib/auth/server-guard"

export const dynamic = "force-dynamic"

/**
 * POST /api/schools/student-portal/session
 * Real standalone Kid/Student Pass Login using Admission Number + 4-Digit Student PIN.
 * Sets an HMAC-SHA256 signed HttpOnly cookie (`bs_student_session`) strictly isolated to
 * that single student's Pocket Pass (NO parent bank account login needed!).
 */
export async function POST(req: NextRequest) {
    try {
        await ensureSchoolManagerTables()
        const body = await req.json().catch(() => ({}))
        const admissionNumber = String(body.admission_number || body.admissionNumber || "").trim().toUpperCase()
        const studentPin = String(body.student_pin || body.studentPin || "").trim()

        if (!admissionNumber || !/^\d{4}$/.test(studentPin)) {
            return NextResponse.json(
                { error: "Enter a valid Admission Number and 4-digit Student PIN." },
                { status: 400 }
            )
        }

        const stuRes = await queryBankSuite(
            `SELECT s.id, s.school_id, s.first_name, s.last_name, s.admission_number,
                    s.class_grade, s.pin_hash, s.pin_salt, s.status,
                    sc.name AS school_name, sc.code AS school_code
             FROM public.bs_school_students s
             JOIN public.bs_schools sc ON sc.id = s.school_id
             WHERE UPPER(s.admission_number) = $1
             LIMIT 1`,
            [admissionNumber]
        )
        const stu = stuRes.rows[0]
        if (!stu) {
            return NextResponse.json(
                { error: `No student found with admission number "${admissionNumber}".` },
                { status: 404 }
            )
        }
        if (stu.status !== "active") {
            return NextResponse.json(
                { error: "This student pass is currently inactive. Contact your school registrar." },
                { status: 403 }
            )
        }
        if (stu.pin_hash && stu.pin_salt) {
            const ok = verifyTransactionPin(studentPin, stu.pin_hash, stu.pin_salt)
            if (!ok) {
                return NextResponse.json({ error: "Incorrect 4-digit Student PIN." }, { status: 401 })
            }
        }

        const fullName = `${stu.first_name} ${stu.last_name}`.trim()
        const token = signStudentSessionToken({
            studentId: Number(stu.id),
            schoolId: Number(stu.school_id),
            admissionNumber: String(stu.admission_number),
            fullName,
        })

        await writeBankAuditLog({
            actorId: `student:${stu.id}`,
            actorEmail: `${stu.admission_number.toLowerCase()}@student.campus.local`,
            actorRole: "student",
            action: "school.student.session_login",
            entityType: "school_student",
            entityId: stu.id,
            ipAddress: extractClientIp(req),
            metadata: { schoolCode: stu.school_code, admissionNumber: stu.admission_number },
        }).catch(() => {})

        const res = NextResponse.json({
            success: true,
            student: {
                id: Number(stu.id),
                fullName,
                admissionNumber: stu.admission_number,
                classGrade: stu.class_grade,
                schoolName: stu.school_name,
                schoolCode: stu.school_code,
            },
        })

        res.cookies.set(STUDENT_SESSION_COOKIE, token, {
            httpOnly: true,
            path: "/",
            maxAge: 60 * 60 * 12,
            sameSite: "lax",
        })

        return res
    } catch (err: any) {
        return NextResponse.json({ error: err?.message || "Student pass sign-in failed." }, { status: 400 })
    }
}

/**
 * DELETE /api/schools/student-portal/session -> Signs out standalone Student Pass session
 */
export async function DELETE() {
    const res = NextResponse.json({ success: true, signedOut: true })
    res.cookies.delete(STUDENT_SESSION_COOKIE)
    return res
}
