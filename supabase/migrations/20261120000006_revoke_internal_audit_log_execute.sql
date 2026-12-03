-- ==============================================================================
-- A1 Chicken Center — Phase 4 Database Migration: Step 6 P0 Audit Security Fix
-- Migration: 20261120000006_revoke_internal_audit_log_execute.sql
-- Description: Additive corrective migration explicitly revoking default PUBLIC
--              and network-role EXECUTE privileges on public.internal_log_admin_action
--              so unauthorized callers cannot directly forge audit log records.
-- ==============================================================================

-- PostgreSQL grants EXECUTE on newly created functions to PUBLIC by default.
-- public.internal_log_admin_action is SECURITY DEFINER and accepts caller-supplied
-- audit fields, so it must only be executable by its owner (and via trusted
-- owner-owned SECURITY DEFINER RPCs), never directly by PUBLIC, anon,
-- authenticated, or service_role.
REVOKE ALL ON FUNCTION public.internal_log_admin_action(
    UUID,
    public.audit_action_enum,
    VARCHAR,
    VARCHAR,
    JSONB
) FROM PUBLIC, anon, authenticated, service_role;
