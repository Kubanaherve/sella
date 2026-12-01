-- Read-only report of the security-relevant state after all migrations.
-- Safe to run on any database: it only reads the system catalogs.

\pset pager off
\pset border 1

\echo == tables in public: RLS state and policy count
SELECT c.relname AS table_name,
       c.relrowsecurity AS rls_enabled,
       (SELECT count(*) FROM pg_policy p WHERE p.polrelid = c.oid) AS policies,
       has_table_privilege('anon', c.oid, 'SELECT') AS anon_select,
       has_table_privilege('anon', c.oid, 'INSERT') AS anon_insert,
       has_table_privilege('authenticated', c.oid, 'SELECT') AS auth_select
FROM pg_class c
JOIN pg_namespace n ON n.oid = c.relnamespace
WHERE n.nspname = 'public' AND c.relkind = 'r'
ORDER BY c.relname;

\echo
\echo == policies in public
SELECT tablename, policyname, cmd,
       array_to_string(roles, ',') AS roles,
       left(regexp_replace(COALESCE(qual, ''), '\s+', ' ', 'g'), 110) AS using_expr,
       left(regexp_replace(COALESCE(with_check, ''), '\s+', ' ', 'g'), 70) AS check_expr
FROM pg_policies
WHERE schemaname = 'public'
ORDER BY tablename, policyname;

\echo
\echo == policies that apply to everyone with no row filter
SELECT tablename, policyname, cmd
FROM pg_policies
WHERE schemaname = 'public'
  AND (qual IS NULL OR btrim(qual) IN ('true', '(true)'))
  AND (with_check IS NULL OR btrim(with_check) IN ('true', '(true)'))
ORDER BY tablename, policyname;

\echo
\echo == functions in public: who may execute
SELECT p.proname || '(' || pg_get_function_identity_arguments(p.oid) || ')' AS function,
       p.prosecdef AS definer,
       has_function_privilege('anon', p.oid, 'EXECUTE') AS anon,
       has_function_privilege('authenticated', p.oid, 'EXECUTE') AS authenticated,
       has_function_privilege('service_role', p.oid, 'EXECUTE') AS service_role
FROM pg_proc p
JOIN pg_namespace n ON n.oid = p.pronamespace
WHERE n.nspname = 'public'
ORDER BY p.prosecdef DESC, p.proname;
