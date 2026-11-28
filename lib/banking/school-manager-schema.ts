import { getBankSuitePool, ensureBankSuiteOperationalTables } from "@/lib/banking/db-pool"

const g = globalThis as typeof globalThis & {
    __banksuiteSchoolTablesReady?: boolean
    __banksuiteSchoolInitPromise?: Promise<void>
}

/**
 * Idempotently provisions all School Manager, Parent-Child Pocket Sub-Account,
 * School Fee Billing, Campus Shop POS, and NFC/RFID/QR Credential tables in public schema.
 */
export async function ensureSchoolManagerTables(): Promise<void> {
    if (g.__banksuiteSchoolTablesReady) return
    if (g.__banksuiteSchoolInitPromise) return g.__banksuiteSchoolInitPromise

    g.__banksuiteSchoolInitPromise = (async () => {
        await ensureBankSuiteOperationalTables()
        const pool = getBankSuitePool()
        await pool.query(`
            -- Add dedicated School Fee & Student Pocket Custody GL Liability account
            INSERT INTO public.banksuite_gl_accounts (code, name, category, normal_side, balance_kobo, description)
            VALUES (
                '2300',
                'School Fee Custody & Student Pocket Sub-Accounts',
                'liability',
                'credit',
                0,
                'Ring-fenced student pocket-money sub-accounts and school tuition custody balances'
            )
            ON CONFLICT (code) DO NOTHING;

            -- 1. Registered Partner Schools
            CREATE TABLE IF NOT EXISTS public.bs_schools (
                id BIGSERIAL PRIMARY KEY,
                code TEXT NOT NULL UNIQUE,
                name TEXT NOT NULL,
                motto TEXT,
                address TEXT,
                contact_email TEXT,
                contact_phone TEXT,
                logo_accent TEXT NOT NULL DEFAULT 'from-emerald-600 via-teal-600 to-cyan-700',
                settlement_account_id INTEGER,
                settlement_nuban TEXT NOT NULL UNIQUE,
                pos_commission_bps INTEGER NOT NULL DEFAULT 50,
                current_term TEXT NOT NULL DEFAULT 'Second Term',
                academic_session TEXT NOT NULL DEFAULT '2026/2027',
                status TEXT NOT NULL DEFAULT 'active',
                metadata JSONB NOT NULL DEFAULT '{}'::jsonb,
                created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
                updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
            );

            -- 2. Reusable School Fee & Dues Schedule Items
            CREATE TABLE IF NOT EXISTS public.bs_school_fee_items (
                id BIGSERIAL PRIMARY KEY,
                school_id BIGINT NOT NULL REFERENCES public.bs_schools(id) ON DELETE CASCADE,
                title TEXT NOT NULL,
                category TEXT NOT NULL DEFAULT 'tuition',
                class_level TEXT NOT NULL DEFAULT 'All Classes',
                term TEXT NOT NULL DEFAULT 'Second Term',
                academic_session TEXT NOT NULL DEFAULT '2026/2027',
                amount_kobo BIGINT NOT NULL,
                is_mandatory BOOLEAN NOT NULL DEFAULT TRUE,
                due_date TIMESTAMPTZ,
                status TEXT NOT NULL DEFAULT 'active',
                created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
            );
            CREATE INDEX IF NOT EXISTS idx_bs_fee_items_school ON public.bs_school_fee_items (school_id, status);

            -- 3. Enrolled Students & Linked Parent->Child Pocket Money Sub-Accounts
            CREATE TABLE IF NOT EXISTS public.bs_school_students (
                id BIGSERIAL PRIMARY KEY,
                school_id BIGINT NOT NULL REFERENCES public.bs_schools(id) ON DELETE CASCADE,
                admission_number TEXT NOT NULL UNIQUE,
                first_name TEXT NOT NULL,
                last_name TEXT NOT NULL,
                class_grade TEXT NOT NULL,
                house_group TEXT,
                avatar_color TEXT NOT NULL DEFAULT 'from-indigo-500 to-blue-600',
                date_of_birth TEXT,
                parent_user_id TEXT NOT NULL,
                parent_customer_id INTEGER,
                parent_main_account_id INTEGER NOT NULL,
                parent_name TEXT NOT NULL,
                parent_email TEXT,
                parent_phone TEXT,
                pocket_account_id INTEGER NOT NULL,
                pocket_nuban TEXT NOT NULL UNIQUE,
                pocket_balance_kobo BIGINT NOT NULL DEFAULT 0,
                daily_spend_limit_kobo BIGINT NOT NULL DEFAULT 500000,
                per_tx_limit_kobo BIGINT NOT NULL DEFAULT 250000,
                pin_required_above_kobo BIGINT NOT NULL DEFAULT 150000,
                pin_hash TEXT,
                pin_salt TEXT,
                allowed_categories JSONB NOT NULL DEFAULT '["feeding","snacks","supplies","uniforms","medical"]'::jsonb,
                auto_allowance_kobo BIGINT NOT NULL DEFAULT 0,
                auto_allowance_frequency TEXT NOT NULL DEFAULT 'none',
                last_allowance_at TIMESTAMPTZ,
                is_frozen BOOLEAN NOT NULL DEFAULT FALSE,
                status TEXT NOT NULL DEFAULT 'active',
                metadata JSONB NOT NULL DEFAULT '{}'::jsonb,
                created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
                updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
            );
            CREATE INDEX IF NOT EXISTS idx_bs_students_school ON public.bs_school_students (school_id);
            CREATE INDEX IF NOT EXISTS idx_bs_students_parent ON public.bs_school_students (parent_user_id);

            -- 4. Student Physical/Digital Identification Credentials (NFC Card, NFC Wristband, RFID Tag, QR Badge)
            CREATE TABLE IF NOT EXISTS public.bs_student_credentials (
                id BIGSERIAL PRIMARY KEY,
                student_id BIGINT NOT NULL REFERENCES public.bs_school_students(id) ON DELETE CASCADE,
                credential_type TEXT NOT NULL DEFAULT 'nfc_card',
                tag_uid TEXT NOT NULL UNIQUE,
                card_serial TEXT NOT NULL UNIQUE,
                display_label TEXT NOT NULL DEFAULT 'Student Smart NFC Card',
                signed_qr_token TEXT NOT NULL UNIQUE,
                tap_count INTEGER NOT NULL DEFAULT 0,
                last_tapped_at TIMESTAMPTZ,
                status TEXT NOT NULL DEFAULT 'active',
                issued_by_email TEXT,
                created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
                updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
            );
            CREATE INDEX IF NOT EXISTS idx_bs_credentials_student ON public.bs_student_credentials (student_id, status);

            -- 5. Termly School Fee & Dues Invoices per Student
            CREATE TABLE IF NOT EXISTS public.bs_school_fee_invoices (
                id BIGSERIAL PRIMARY KEY,
                invoice_ref TEXT NOT NULL UNIQUE,
                school_id BIGINT NOT NULL REFERENCES public.bs_schools(id) ON DELETE CASCADE,
                student_id BIGINT NOT NULL REFERENCES public.bs_school_students(id) ON DELETE CASCADE,
                parent_user_id TEXT NOT NULL,
                term TEXT NOT NULL DEFAULT 'Second Term',
                academic_session TEXT NOT NULL DEFAULT '2026/2027',
                total_amount_kobo BIGINT NOT NULL,
                paid_amount_kobo BIGINT NOT NULL DEFAULT 0,
                status TEXT NOT NULL DEFAULT 'unpaid',
                line_items JSONB NOT NULL DEFAULT '[]'::jsonb,
                due_date TIMESTAMPTZ,
                paid_at TIMESTAMPTZ,
                last_payment_ref TEXT,
                gl_journal_ref TEXT,
                created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
                updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
            );
            CREATE INDEX IF NOT EXISTS idx_bs_school_invoices_parent ON public.bs_school_fee_invoices (parent_user_id, status);
            CREATE INDEX IF NOT EXISTS idx_bs_school_invoices_school ON public.bs_school_fee_invoices (school_id, status);

            -- 6. Registered Campus Shops / Vendors & POS Terminals
            CREATE TABLE IF NOT EXISTS public.bs_school_shops (
                id BIGSERIAL PRIMARY KEY,
                school_id BIGINT NOT NULL REFERENCES public.bs_schools(id) ON DELETE CASCADE,
                shop_code TEXT NOT NULL UNIQUE,
                name TEXT NOT NULL,
                category TEXT NOT NULL DEFAULT 'feeding',
                location_label TEXT,
                operator_name TEXT NOT NULL,
                operator_phone TEXT,
                terminal_id TEXT NOT NULL UNIQUE,
                settlement_account_id INTEGER NOT NULL,
                settlement_nuban TEXT NOT NULL UNIQUE,
                total_sales_kobo BIGINT NOT NULL DEFAULT 0,
                tx_count INTEGER NOT NULL DEFAULT 0,
                catalog JSONB NOT NULL DEFAULT '[]'::jsonb,
                status TEXT NOT NULL DEFAULT 'active',
                created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
                updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
            );
            CREATE INDEX IF NOT EXISTS idx_bs_shops_school ON public.bs_school_shops (school_id, status);

            -- 7. Unified School & Campus POS Transaction Ledger
            CREATE TABLE IF NOT EXISTS public.bs_school_transactions (
                id BIGSERIAL PRIMARY KEY,
                reference TEXT NOT NULL UNIQUE,
                tx_type TEXT NOT NULL,
                school_id BIGINT NOT NULL REFERENCES public.bs_schools(id) ON DELETE CASCADE,
                student_id BIGINT REFERENCES public.bs_school_students(id) ON DELETE SET NULL,
                shop_id BIGINT REFERENCES public.bs_school_shops(id) ON DELETE SET NULL,
                invoice_id BIGINT REFERENCES public.bs_school_fee_invoices(id) ON DELETE SET NULL,
                credential_id BIGINT REFERENCES public.bs_student_credentials(id) ON DELETE SET NULL,
                auth_method TEXT NOT NULL DEFAULT 'parent_portal',
                amount_kobo BIGINT NOT NULL,
                fee_kobo BIGINT NOT NULL DEFAULT 0,
                balance_before_kobo BIGINT,
                balance_after_kobo BIGINT,
                item_summary TEXT,
                line_items JSONB NOT NULL DEFAULT '[]'::jsonb,
                narration TEXT,
                gl_journal_ref TEXT,
                status TEXT NOT NULL DEFAULT 'successful',
                actor_email TEXT,
                metadata JSONB NOT NULL DEFAULT '{}'::jsonb,
                created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
            );
            CREATE INDEX IF NOT EXISTS idx_bs_school_tx_created ON public.bs_school_transactions (created_at DESC);
            CREATE INDEX IF NOT EXISTS idx_bs_school_tx_student ON public.bs_school_transactions (student_id, created_at DESC);
            CREATE INDEX IF NOT EXISTS idx_bs_school_tx_shop ON public.bs_school_transactions (shop_id, created_at DESC);

            -- 8. Multi-Stakeholder Office Memberships & Role Access Registry
            CREATE TABLE IF NOT EXISTS public.bs_school_memberships (
                id BIGSERIAL PRIMARY KEY,
                persona_key TEXT NOT NULL UNIQUE,
                user_id TEXT,
                display_name TEXT NOT NULL,
                email TEXT,
                phone TEXT,
                office_role TEXT NOT NULL, -- bank_superadmin | bank_staff | school_principal | school_bursar | school_registrar | school_welfare | parent | student | shop_owner | shop_cashier
                office_title TEXT NOT NULL,
                school_id BIGINT REFERENCES public.bs_schools(id) ON DELETE CASCADE,
                shop_id BIGINT REFERENCES public.bs_school_shops(id) ON DELETE CASCADE,
                student_id BIGINT REFERENCES public.bs_school_students(id) ON DELETE CASCADE,
                permissions JSONB NOT NULL DEFAULT '[]'::jsonb,
                is_demo_persona BOOLEAN NOT NULL DEFAULT FALSE,
                status TEXT NOT NULL DEFAULT 'active',
                created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
                updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
            );
            CREATE INDEX IF NOT EXISTS idx_bs_memberships_user ON public.bs_school_memberships (user_id, status);
            CREATE INDEX IF NOT EXISTS idx_bs_memberships_role ON public.bs_school_memberships (office_role, school_id);

            -- 9. School Bursary & Campus Shop Settlement Payouts
            CREATE TABLE IF NOT EXISTS public.bs_school_payouts (
                id BIGSERIAL PRIMARY KEY,
                reference TEXT NOT NULL UNIQUE,
                entity_type TEXT NOT NULL, -- school | shop
                school_id BIGINT NOT NULL REFERENCES public.bs_schools(id) ON DELETE CASCADE,
                shop_id BIGINT REFERENCES public.bs_school_shops(id) ON DELETE SET NULL,
                source_account_id INTEGER NOT NULL,
                source_nuban TEXT NOT NULL,
                destination_bank TEXT NOT NULL,
                destination_account TEXT NOT NULL,
                destination_name TEXT NOT NULL,
                amount_kobo BIGINT NOT NULL,
                narration TEXT,
                gl_journal_ref TEXT,
                status TEXT NOT NULL DEFAULT 'settled',
                requested_by_name TEXT,
                requested_by_email TEXT,
                created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
            );
            CREATE INDEX IF NOT EXISTS idx_bs_school_payouts_school ON public.bs_school_payouts (school_id, created_at DESC);

            -- 10. School Welfare, Nutrition & Health Desk Notes
            CREATE TABLE IF NOT EXISTS public.bs_student_welfare_notes (
                id BIGSERIAL PRIMARY KEY,
                school_id BIGINT NOT NULL REFERENCES public.bs_schools(id) ON DELETE CASCADE,
                student_id BIGINT NOT NULL REFERENCES public.bs_school_students(id) ON DELETE CASCADE,
                note_type TEXT NOT NULL DEFAULT 'feeding', -- feeding | dietary | health | behavioral | parent_alert
                severity TEXT NOT NULL DEFAULT 'info', -- info | caution | urgent
                message TEXT NOT NULL,
                recorded_by_name TEXT NOT NULL,
                recorded_by_role TEXT NOT NULL DEFAULT 'school_welfare',
                created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
            );
            CREATE INDEX IF NOT EXISTS idx_bs_welfare_student ON public.bs_student_welfare_notes (student_id, created_at DESC);
        `)
        g.__banksuiteSchoolTablesReady = true
    })().finally(() => {
        g.__banksuiteSchoolInitPromise = undefined
    })

    return g.__banksuiteSchoolInitPromise
}
