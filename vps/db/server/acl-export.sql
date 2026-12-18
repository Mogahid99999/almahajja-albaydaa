-- Privileges of the public schema as GRANT/REVOKE statements, to replay AFTER a restore.
-- Why: a restore creates every object under this server's default privileges (anon, authenticated and
-- service_role get table rights and EXECUTE) and pg_dump only records what an object HAS, never what it
-- was denied, so without this the restored database is wider than the one it was taken from.
with f as (
  select p.oid::regprocedure::text obj, 'function' kind, p.proacl acl from pg_proc p
   where p.pronamespace = 'public'::regnamespace and p.prokind in ('f', 'p')
  union all
  select c.oid::regclass::text, case when c.relkind = 'S' then 'sequence' else 'table' end, c.relacl from pg_class c
   where c.relnamespace = 'public'::regnamespace and c.relkind in ('r', 'v', 'm', 'S', 'p', 'f')
)
select line from (
  select 0 o, format('revoke all on %s %s from anon, authenticated, service_role, public;', kind, obj) line from f
  union all
  select 1, format('grant %s on %s %s to %s;', string_agg(distinct a.privilege_type, ', '), kind, obj,
                   case when a.grantee = 0 then 'public' else a.grantee::regrole::text end)
    from f cross join lateral aclexplode(f.acl) a
   where a.grantee = 0 or a.grantee::regrole::text in ('anon', 'authenticated', 'service_role')
   group by kind, obj, a.grantee
  union all
  select 2, format('grant execute on function %s to public;', obj) from f where kind = 'function' and acl is null
) t order by o, line;
