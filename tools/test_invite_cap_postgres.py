"""Isolated PostgreSQL integration: no Neon, secrets or real learner data."""
import os
import subprocess
import time

def sql(statement, expected_error=None):
    p = subprocess.run(["psql", "-X", "-A", "-t", "-q", "-v", "ON_ERROR_STOP=1", "-c", statement],
                       capture_output=True, text=True)
    if expected_error:
        assert p.returncode != 0 and expected_error in p.stderr, (statement, p.stderr)
    else:
        assert p.returncode == 0, (statement, p.stderr)
    return p.stdout.strip()

def migration(path):
    subprocess.run(["psql", "-X", "-q", "-v", "ON_ERROR_STOP=1", "-f", path], check=True)

sql("CREATE ROLE anonymous NOLOGIN; CREATE ROLE authenticated NOLOGIN; CREATE SCHEMA auth; CREATE SCHEMA neon_auth; CREATE FUNCTION auth.user_id() RETURNS text LANGUAGE sql STABLE AS $$ SELECT current_setting('qa.uid',true) $$; GRANT USAGE ON SCHEMA auth TO authenticated; CREATE TABLE neon_auth.\"user\" (id text PRIMARY KEY,email text,\"emailVerified\" boolean)")
migration("db/migrations/0001_private_user_sync.sql")
migration("db/migrations/0002_invite_only_access.sql")
sql("INSERT INTO public.li_invited_emails(email) SELECT 'qa-'||i||'@example.invalid' FROM generate_series(1,29) i")
sql("INSERT INTO neon_auth.\"user\" VALUES ('a','qa-1@example.invalid',true),('b','qa-2@example.invalid',true),('c','uninvited@example.invalid',true)")
sql("INSERT INTO public.li_user_state(owner_id,item_type,item_id,payload) VALUES ('a','note','qa','{}'),('b','note','qa','{}')")
migration("db/migrations/0004_invite_cap_30.sql")
assert sql("SELECT count(*) FROM public.li_invited_emails WHERE revoked_at IS NULL") == "29"
assert sql("SELECT * FROM public.li_approve_invite('qa-30@example.invalid')") == "30|0|t"
assert sql("SELECT * FROM public.li_approve_invite('qa-30@example.invalid')") == "30|0|f"
sql("SELECT * FROM public.li_approve_invite('qa-31@example.invalid')", "LI_INVITE_CAP_REACHED_30")
sql("INSERT INTO public.li_invited_emails(email) VALUES ('qa-31@example.invalid')", "LI_INVITE_CAP_REACHED_30")
sql("INSERT INTO public.li_invited_emails(email,revoked_at) VALUES ('qa-31@example.invalid',now())")
sql("UPDATE public.li_invited_emails SET revoked_at=NULL WHERE email='qa-31@example.invalid'", "LI_INVITE_CAP_REACHED_30")
sql("UPDATE public.li_invited_emails SET revoked_at=now() WHERE email='qa-30@example.invalid'")
assert sql("SELECT * FROM public.li_approve_invite('qa-31@example.invalid')") == "30|0|t"
sql("UPDATE public.li_invited_emails SET revoked_at=now() WHERE email='qa-31@example.invalid'")
sql("BEGIN ISOLATION LEVEL REPEATABLE READ; SELECT * FROM public.li_approve_invite('qa-32@example.invalid'); COMMIT", "LI_INVITE_CAP_REQUIRES_READ_COMMITTED")
sql("BEGIN ISOLATION LEVEL REPEATABLE READ; INSERT INTO public.li_invited_emails(email) VALUES ('qa-32@example.invalid'); COMMIT", "LI_INVITE_CAP_REQUIRES_READ_COMMITTED")
# A real concurrent transaction holds the same advisory lock until commit.
# The competing direct insert must observe the committed 30th row and roll back.
a = subprocess.Popen(["psql", "-X", "-A", "-t", "-q", "-v", "ON_ERROR_STOP=1", "-c",
    "BEGIN; SELECT * FROM public.li_approve_invite('qa-race-a@example.invalid'); SELECT pg_sleep(4); COMMIT"],
    stdout=subprocess.PIPE, stderr=subprocess.PIPE, text=True)
try:
    deadline = time.monotonic() + 3
    while time.monotonic() < deadline:
        if sql("SELECT count(*) FROM pg_locks WHERE locktype='advisory' AND classid=5610 AND objid=30 AND granted") == "1":
            break
        time.sleep(0.05)
    else:
        raise AssertionError("Concurrent lock was not observed")
    sql("INSERT INTO public.li_invited_emails(email) VALUES ('qa-race-b@example.invalid')", "LI_INVITE_CAP_REACHED_30")
    out, err = a.communicate(timeout=10)
    assert a.returncode == 0 and "30|0|t" in out, err
finally:
    if a.poll() is None:
        a.kill()
        a.communicate()
assert sql("SELECT count(*) FROM public.li_invited_emails WHERE revoked_at IS NULL") == "30"
assert sql("SELECT count(*) FROM public.li_invited_emails WHERE email='qa-race-b@example.invalid'") == "0"
for role in ("anonymous", "authenticated"):
    sql(f"SET ROLE {role}; SELECT * FROM public.li_approve_invite('qa-unauthorized@example.invalid')", "permission denied")
    sql(f"SET ROLE {role}; INSERT INTO public.li_invited_emails(email) VALUES ('qa-unauthorized@example.invalid')", "permission denied")
    sql(f"SET ROLE {role}; SELECT email FROM public.li_invited_emails", "permission denied")
assert sql("SET ROLE authenticated; SET qa.uid='a'; SELECT public.li_is_invited(); SELECT count(*) FROM public.li_user_state") == "t\n1"
assert sql("SET ROLE authenticated; SET qa.uid='c'; SELECT public.li_is_invited(); SELECT count(*) FROM public.li_user_state") == "f\n0"
assert sql("SELECT count(*) FROM public.li_user_state") == "2"
print("LI_INVITE_CAP_POSTGRES_PASS: 29→30, 31 denied, direct write/reactivation, duplicate, revoke, concurrent lock, stale snapshot denial, role permissions, owner RLS, existing rows preserved")
