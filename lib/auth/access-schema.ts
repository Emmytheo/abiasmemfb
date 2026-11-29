import { getBankSuitePool } from "@/lib/banking/db-pool"

let accessTablesReady = false

/**
 * Ensures PostgreSQL tables for BankSuite Unified Role Assignments & RBAC overrides exist.
 * Idempotent & concurrency-safe.
 */
export async function ensureAccessMatrixTables(): Promise<void> {
    if (accessTablesReady) return
    const pool = getBankSuitePool()

    await pool.query(`
        CREATE TABLE IF NOT EXISTS public.bs_user_role_assignments (
            id SERIAL PRIMARY KEY,
            profile_key VARCHAR(128) NOT NULL UNIQUE,
            user_id VARCHAR(128),
            email VARCHAR(200),
            display_name VARCHAR(160) NOT NULL,
            persona_role VARCHAR(64) NOT NULL,
            role_title VARCHAR(160),
            scope_type VARCHAR(32) NOT NULL DEFAULT 'bank',
            scope_entity_id VARCHAR(128),
            scope_label VARCHAR(200),
            owner_user_id VARCHAR(128),
            school_id INTEGER,
            shop_id INTEGER,
            student_id INTEGER,
            custom_permissions JSONB NOT NULL DEFAULT '[]'::jsonb,
            denied_permissions JSONB NOT NULL DEFAULT '[]'::jsonb,
            status VARCHAR(24) NOT NULL DEFAULT 'active',
            is_seeded BOOLEAN NOT NULL DEFAULT FALSE,
            granted_by_email VARCHAR(200),
            created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
            updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
        );

        CREATE INDEX IF NOT EXISTS idx_bs_role_assign_user ON public.bs_user_role_assignments(user_id);
        CREATE INDEX IF NOT EXISTS idx_bs_role_assign_email ON public.bs_user_role_assignments(LOWER(email));
        CREATE INDEX IF NOT EXISTS idx_bs_role_assign_role ON public.bs_user_role_assignments(persona_role);
        CREATE INDEX IF NOT EXISTS idx_bs_role_assign_status ON public.bs_user_role_assignments(status);
    `)

    accessTablesReady = true
}
