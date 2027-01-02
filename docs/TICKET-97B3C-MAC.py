"""Local Mac database stage for Ticket 97B.3C. Inventory only unless --prepare."""
import argparse
import json
import os
from pathlib import Path
import re
import secrets
import socket
import subprocess
import tempfile
import time

PIN = "d333d874808d2f98be3fa2b45c8277852460bf72"
CONTEXT = "desktop-linux"
DB = "wa97c_db"
DATA = "wa97c_pgdata"
NET = "wa97c_net"
PORT = "55432"
LABEL = "dietavity.wa97c.run"
MIGRATIONS = (
    "20261224_ticket_97b3b_payments.sql",
    "20261225_ticket_97b3b_review.sql",
    "20261226_ticket_97b3c_oxxo_terminal_failure.sql",
)


def require(ok, detail):
    if not ok:
        raise SystemExit("BLOCKED: " + detail)


def run(*args, **kwargs):
    return subprocess.run(args, check=True, text=True, stdout=subprocess.PIPE, **kwargs).stdout.strip()


def docker(*args, **kwargs):
    return run("docker", "--context", CONTEXT, *args, **kwargs)


def inspect(kind, target, fields):
    # Inspect only the selected fields. Keep environments out of operator output.
    fmt = "[" + ",".join("{{json ." + field + "}}" for field in fields.split()) + "]"
    return json.loads(docker(kind, "inspect", "--format", fmt, target))


def preflight():
    require(not any(os.getenv(k) for k in ("DOCKER_HOST", "DOCKER_CONTEXT", "DOCKER_CONFIG",
                                          "DOCKER_TLS_VERIFY", "DOCKER_CERT_PATH", "DOCKER_API_VERSION")),
            "start in a clean Mac shell without Docker overrides")
    require(run("docker", "context", "show") == CONTEXT, "expected active context desktop-linux")
    endpoint = docker("context", "inspect", CONTEXT, "--format", "{{.Endpoints.docker.Host}}")
    require(endpoint == "unix://" + str(Path.home() / ".docker/run/docker.sock"),
            "unexpected Desktop endpoint " + endpoint)
    require(docker("version", "--format", "{{.Server.Version}}") == "29.8.0", "review Docker version")
    head = run("git", "rev-parse", "HEAD")
    require(not run("git", "status", "--porcelain", "--", "docs/TICKET-97B3C-MAC.py",
                    "docs/TICKET-97B3C-SANDBOX-RUNBOOK.md"), "use the committed operator packet")
    remote = run("git", "ls-remote", "--exit-code", "origin", "refs/pull/32/head")
    require(remote.split() == [head, "refs/pull/32/head"], "checkout must match the current PR #32 head")
    run("git", "merge-base", "--is-ancestor", PIN, head)
    changed = run("git", "diff", "--no-renames", "--name-only", PIN, head).splitlines()
    require(set(changed) <= {"docs/TICKET-97B3C-MAC.py", "docs/TICKET-97B3C-SANDBOX-RUNBOOK.md",
                             "test/ticket-97b3c-mac.test.js", "docs/TICKET-97B3C-N8N.cjs",
                             "test/ticket-97b3c-n8n.test.js"},
            "application snapshot changed since review")
    for kind, command in (("container", ["ps", "-a"]), ("volume", ["volume", "ls"]),
                          ("network", ["network", "ls"])):
        fmt = "{{.Names}}" if kind == "container" else "{{.Name}}"
        for name in docker(*command, "--format", fmt).splitlines():
            require("wa97c" not in name.lower(), kind + " name reserved: " + name)
        for label in ("com.docker.compose.project", "com.supabase.cli.project", "com.supabase.project", LABEL):
            key = LABEL if label == LABEL else label + "=wa97c"
            require(not docker(*command, "-q", "--filter", "label=" + key), kind + " label " + key)
    # PostgreSQL has no host binding. Only the later editor needs a Mac port.
    for cid in docker("ps", "-aq", "--no-trunc").splitlines():
        name, bindings = inspect("container", cid, "Name HostConfig.PortBindings")
        for entries in (bindings or {}).values():
            for entry in entries or []:
                require(entry["HostPort"] != "15678", "editor port reserved by " + name)
    with socket.socket() as probe:
        try:
            probe.bind(("127.0.0.1", 15678))
        except OSError as exc:
            raise SystemExit(f"BLOCKED: editor loopback TCP 15678 unavailable: {exc}")
    print("Inventory clear. No reservation until Docker allocates the resources.")


def export_source(root):
    with tempfile.TemporaryFile() as archive:
        subprocess.run(["git", "archive", PIN], stdout=archive, check=True)
        archive.seek(0)
        run("tar", "-xf", "-", "-C", str(root), stdin=archive)
    require(not (root / ".env").exists(), "unexpected environment file")
    (root / "evidence.sql").write_bytes((root / "docs/TICKET-97B3C-EVIDENCE.sql").read_bytes())
    return restore_stream(root)


def restore_stream(root):
    """Keep the pinned files intact and preserve stdin line numbers for psql."""
    schema = (root / "database/schema.sql").read_bytes()
    stream = bytearray(schema)
    begin, commit = b"BEGIN;", b"COMMIT;"
    pos = 0
    for name in MIGRATIONS:
        sql = (root / "database/migrations" / name).read_bytes()
        start = schema.find(sql)
        require(start >= pos and start == schema.rfind(sql), "snapshot drift: " + name)
        require(sql.startswith(begin + b"\n") and sql.endswith(commit + b"\n"),
                "unreviewed transaction boundary: " + name)
        pos = start + len(sql)
        # psql -1 alone would commit early on each embedded COMMIT.
        for offset, wrapper in ((start, begin), (pos - 1 - len(commit), commit)):
            stream[offset:offset + len(wrapper)] = b" " * len(wrapper)
        print("Verified once in snapshot:", name)
    require(not re.search(rb"(?im)^[ \t]*(?:BEGIN|COMMIT|ROLLBACK|START TRANSACTION)[ \t]*;", stream),
            "unexpected transaction control in pinned stream")
    return bytes(stream)


GATEWAY_MODE = "com.docker.network.bridge.gateway_mode_ipv4"


def check_bridge(network, run_id, expected):
    internal, driver, opts, members, labels, ipv6 = inspect(
        "network", network, "Internal Driver Options Containers Labels EnableIPv6")
    require(internal is True and driver == "bridge" and opts and opts.get(GATEWAY_MODE) == "isolated"
            and not ipv6 and set(members or {}) == expected and labels.get(LABEL) == run_id,
            "unexpected bridge isolation, ownership or members")


def check_isolation(network, run_id, cid):
    check_bridge(network, run_id, {cid})
    nets, published = inspect("container", cid, "NetworkSettings.Networks NetworkSettings.Ports")
    endpoint = next(iter(nets.values()), {})
    require(len(nets) == 1 and endpoint.get("NetworkID") == network and not endpoint.get("Gateway")
            and not endpoint.get("IPv6Gateway") and not any((published or {}).values()),
            "unexpected network, gateway or published address")
    routes = docker("exec", cid, "cat", "/proc/net/route")
    require(routes.startswith("Iface") and all(row.split()[1] != "00000000" for row in routes.splitlines()[1:]),
            "unexpected IPv4 default route")


def create_cluster(root, image, tag):
    network = docker("network", "create", "--driver", "bridge", "--internal",
                     "--opt", GATEWAY_MODE + "=isolated", "--label", tag, NET)
    (root / "network.id").write_text(network)
    check_bridge(network, root.name, set())
    docker("volume", "create", "--driver", "local", "--label", tag, DATA)
    labels, driver, opts = inspect("volume", DATA, "Labels Driver Options")
    require(labels and labels.get(LABEL) == root.name and driver == "local" and not opts,
            "volume collision or external storage")
    require(not docker("ps", "-aq", "--filter", "volume=" + DATA), "volume already attached")
    password = secrets.token_hex(32)
    # Supply the disposable secret via the child environment, never an argument.
    cid = docker("create", "--pull=never", "--name", DB, "--label", tag,
                 "--network", network, "--network-alias", "wa97c-db",
                 "--dns", "127.0.0.1", "--cap-drop", "NET_RAW",
                 "--mount", f"type=volume,src={DATA},dst=/var/lib/postgresql/data,volume-nocopy",
                 "-e", "POSTGRES_PASSWORD", "-e", "PGPASSWORD",
                 "-e", "POSTGRES_HOST=/var/run/postgresql", "-e", "POSTGRES_DB=postgres",
                 "-e", "PGDATABASE=postgres", "-e", f"PGPORT={PORT}", "-e", f"POSTGRES_PORT={PORT}",
                 image, "postgres", "-c", "config_file=/etc/postgresql/postgresql.conf",
                 "-c", "wal_level=logical", "-c", f"port={PORT}",
                 env=dict(os.environ, POSTGRES_PASSWORD=password, PGPASSWORD=password))
    (root / "db.id").write_text(cid)
    mounts, ports, labels, mode = inspect("container", cid,
        "Mounts HostConfig.PortBindings Config.Labels HostConfig.NetworkMode")
    require(len(mounts) == 1 and mounts[0]["Type"] == "volume" and mounts[0].get("Name") == DATA and
            mounts[0]["Destination"] == "/var/lib/postgresql/data", "unexpected database mounts")
    require(labels.get(LABEL) == root.name and mode in (NET, network), "wrong run or network")
    require(not ports, "database must have no published ports")
    check_bridge(network, root.name, set())
    require(inspect("volume", DATA, "Labels")[0].get(LABEL) == root.name, "volume changed")
    docker("start", cid)
    check_isolation(network, root.name, cid)
    for _ in range(90):
        if docker("container", "inspect", "--format", "{{.State.Running}}", cid) != "true":
            raise SystemExit("BLOCKED: database stopped during bootstrap")
        ready = subprocess.run(["docker", "--context", CONTEXT, "exec", cid,
                                "pg_isready", "-h", "127.0.0.1", "-p", PORT, "-U", "supabase_admin",
                                "-d", "postgres"], stdout=subprocess.DEVNULL)
        if ready.returncode == 0:
            break
        time.sleep(1)
    else:
        raise SystemExit("BLOCKED: PostgreSQL readiness failed")
    check_isolation(network, root.name, cid)
    print("Verified internal DB only, no host ports or default route", cid, network, DATA)
    return cid


BOOTSTRAP = """
SET LOCAL search_path = pg_catalog;
DO $bootstrap$
DECLARE missing text;
BEGIN
 IF current_setting('server_version_num')::int / 10000 <> 17
    OR current_setting('wal_level') <> 'logical'
    OR NOT (SELECT rolsuper FROM pg_roles WHERE rolname=current_user)
    OR NOT EXISTS (SELECT FROM pg_namespace WHERE nspname='public' AND nspowner='pg_database_owner'::regrole)
    OR NOT EXISTS (SELECT FROM pg_database WHERE datname=current_database() AND datdba=current_user::regrole)
    OR NOT EXISTS (SELECT FROM pg_language WHERE lanname='plpgsql')
 THEN RAISE EXCEPTION 'expected stock PG17, logical WAL, bootstrap authority, template0 and plpgsql'; END IF;

 IF EXISTS (SELECT FROM pg_namespace WHERE nspname NOT IN ('public','information_schema')
            AND nspname !~ '^pg_')
    OR EXISTS (SELECT FROM pg_extension WHERE extname <> 'plpgsql')
    OR EXISTS (SELECT FROM pg_proc WHERE pronamespace='public'::regnamespace)
    OR EXISTS (SELECT FROM pg_type WHERE typnamespace='public'::regnamespace)
    OR EXISTS (SELECT FROM pg_publication) OR EXISTS (SELECT FROM pg_event_trigger)
    OR EXISTS (SELECT FROM pg_roles WHERE rolname IN ('twilio_ledger_audit_view_owner','twilio_ledger_auditor'))
 THEN RAISE EXCEPTION 'expected pristine template0 and fresh audit namespace'; END IF;

 SELECT string_agg(name, ', ' ORDER BY name) INTO missing
 FROM unnest(ARRAY['postgres','supabase_admin','supabase_auth_admin','supabase_storage_admin',
                   'pgbouncer','dashboard_user','anon','authenticated','service_role']) AS required(name)
 WHERE NOT EXISTS (SELECT FROM pg_roles WHERE rolname=name);
 RAISE NOTICE 'wa97c PG %, WAL %, missing stock roles: %, realtime owner present: %',
    current_setting('server_version'), current_setting('wal_level'), coalesce(missing,'none'),
    EXISTS (SELECT FROM pg_roles WHERE rolname='supabase_realtime_admin');
 IF missing IS NOT NULL THEN RAISE EXCEPTION 'missing image roles: %', missing; END IF;

 SELECT string_agg(name, ', ' ORDER BY name) INTO missing
 FROM unnest(ARRAY['btree_gist','pg_stat_statements','pgcrypto','uuid-ossp','supabase_vault']) AS required(name)
 WHERE NOT EXISTS (SELECT FROM pg_available_extensions a WHERE a.name=required.name AND a.default_version IS NOT NULL);
 IF missing IS NOT NULL THEN RAISE EXCEPTION 'missing extension files: %', missing; END IF;

 IF NOT EXISTS (SELECT FROM pg_roles WHERE rolname='supabase_realtime_admin') THEN
    CREATE ROLE supabase_realtime_admin NOLOGIN NOINHERIT NOSUPERUSER NOCREATEDB NOCREATEROLE
        NOREPLICATION NOBYPASSRLS;
    RAISE NOTICE 'wa97c created owner-only supabase_realtime_admin';
 ELSIF EXISTS (SELECT FROM pg_roles WHERE rolname='supabase_realtime_admin'
               AND (rolcanlogin OR rolsuper OR rolcreatedb OR rolcreaterole OR rolreplication OR rolbypassrls))
    OR EXISTS (SELECT FROM pg_auth_members WHERE 'supabase_realtime_admin'::regrole IN (member,roleid))
 THEN RAISE EXCEPTION 'unexpected realtime owner attributes or memberships';
 END IF;
END $bootstrap$;
SELECT name, default_version FROM pg_available_extensions
 WHERE name IN ('btree_gist','pg_stat_statements','pgcrypto','uuid-ossp','supabase_vault') ORDER BY name;
CREATE EXTENSION btree_gist WITH SCHEMA public;
"""


EVIDENCE = """
SELECT current_database(), current_user, current_setting('app.wa97c_disposable'),
       public.commercial_episode_feature_enabled(), current_setting('app.dietavity_commercial_episode_enabled'),
       current_setting('app.wa_test_payments'),
       (SELECT count(*) FROM public.wa_checkout_attempts),
       (SELECT count(*) FROM public.messages),
       (SELECT count(*) FROM public.commercial_entitlements),
       to_regprocedure('public.reserve_wa_checkout(uuid,text,text)') IS NOT NULL,
       to_regprocedure('public.owner_wa_refund(uuid,uuid)') IS NOT NULL,
       to_regprocedure('public.record_wa_checkout(uuid,uuid,jsonb)') IS NOT NULL,
       EXISTS (SELECT FROM pg_constraint WHERE conrelid='public.wa_checkout_attempts'::regclass
               AND conname='wa_oxxo_closure_shape' AND convalidated);
"""
EXPECTED = "wa97c_sandbox|supabase_admin|wa97c|f|off|off|0|0|0|t|t|t|t"


# The read-only evidence is also an assertion inside the restore transaction.
VERIFY = """
DO $verify$
DECLARE evidence text;
BEGIN
 IF EXISTS (SELECT FROM pg_roles WHERE rolname='supabase_realtime_admin'
            AND (rolcanlogin OR rolsuper OR rolcreatedb OR rolcreaterole OR rolreplication OR rolbypassrls))
    OR (SELECT typowner FROM pg_type WHERE oid='realtime.action'::regtype)
       IS DISTINCT FROM 'supabase_realtime_admin'::regrole
    OR (SELECT pubowner FROM pg_publication WHERE pubname='supabase_realtime')
       IS DISTINCT FROM 'postgres'::regrole
    OR (SELECT count(*) FROM pg_event_trigger WHERE evtowner='supabase_admin'::regrole) <> 6
    OR (SELECT count(*) FROM pg_class WHERE relrowsecurity) <> 56
    OR (SELECT count(*) FROM pg_class WHERE relforcerowsecurity) <> 20
    OR NOT EXISTS (SELECT FROM pg_class WHERE oid='public.wa_checkout_attempts'::regclass
                   AND relowner='supabase_admin'::regrole AND relrowsecurity AND relforcerowsecurity)
    OR NOT EXISTS (SELECT FROM pg_class WHERE oid='realtime.messages'::regclass
                   AND relowner='supabase_realtime_admin'::regrole AND relrowsecurity)
    OR (SELECT relowner FROM pg_class WHERE oid='auth.users'::regclass)
       IS DISTINCT FROM 'supabase_auth_admin'::regrole
    OR (SELECT relowner FROM pg_class WHERE oid='storage.objects'::regclass)
       IS DISTINCT FROM 'supabase_storage_admin'::regrole
    OR (SELECT relowner FROM pg_class WHERE oid='public.messages'::regclass)
       IS DISTINCT FROM 'postgres'::regrole
    OR (SELECT nspowner FROM pg_namespace WHERE nspname='pgbouncer')
       IS DISTINCT FROM 'pgbouncer'::regrole
    OR NOT has_schema_privilege('supabase_realtime_admin','realtime','USAGE')
    OR NOT has_schema_privilege('supabase_realtime_admin','realtime','CREATE')
    OR NOT has_function_privilege('service_role','public.reserve_wa_checkout(uuid,text,text)','EXECUTE')
    OR EXISTS (SELECT FROM pg_roles WHERE rolname IN ('anon','authenticated','service_role')
               AND (has_table_privilege(oid,'public.wa_checkout_attempts','SELECT,INSERT,UPDATE,DELETE')
                 OR has_function_privilege(oid,'public.owner_wa_refund(uuid,uuid)','EXECUTE')))
 THEN RAISE EXCEPTION 'sandbox ownership, privileges or row security drift'; END IF;
 SELECT checks::text INTO evidence FROM (
""" + EVIDENCE.strip().removesuffix(";") + """
 ) AS checks;
 IF evidence IS DISTINCT FROM '(""" + EXPECTED.replace("|", ",") + """)' THEN
    RAISE EXCEPTION 'sandbox gates, empty ledgers or payment contract failed';
 END IF;
END $verify$;
"""


def restore_snapshot(root, args, marker, schema):
    require(re.fullmatch(r"[0-9a-f]{48}", marker), "wrong run marker format")
    guard = f"""
DO $$ BEGIN
 IF current_database() <> 'wa97c_sandbox' OR current_user <> 'supabase_admin'
    OR current_setting('app.wa97c_run',true) IS DISTINCT FROM '{marker}'
    OR current_setting('app.wa97c_disposable',true) IS DISTINCT FROM 'wa97c'
    OR current_setting('app.wa_test_payments',true) IS DISTINCT FROM 'off'
    OR current_setting('app.dietavity_commercial_episode_enabled',true) IS DISTINCT FROM 'off'
    OR EXISTS (SELECT FROM pg_tables WHERE schemaname='public')
 THEN RAISE EXCEPTION 'wrong, enabled or populated database'; END IF;
END $$;
"""
    log = root / "restore.log"
    command = args + ["--single-transaction", "-v", "ON_ERROR_STOP=1", "-v", "VERBOSITY=verbose",
                      "-c", guard, "-c", BOOTSTRAP, "-c", "SELECT 'wa97c:schema'",
                      "-f", "-", "-c", "SELECT 'wa97c:verify'", "-c", VERIFY]
    with log.open("x") as output:
        result = subprocess.run(command, input=schema, stdout=output, stderr=subprocess.STDOUT)
    if result.returncode:
        report = log.read_text(errors="replace")
        phase = "prerequisites"
        if "wa97c:schema" in report:
            phase = "schema"
        if "wa97c:verify" in report:
            phase = "validation/commit"
        # Keep SQL, values and verbose error context in the run-private log.
        failure = re.search(r"(?m)^(?:psql:<stdin>:(\d+): )?(?:ERROR|FATAL):\s+([A-Z0-9]{5}):", report)
        if failure:
            phase += " SQLSTATE " + failure[2]
            if failure[1]:
                phase += " schema.sql:" + failure[1]
        raise SystemExit(f"BLOCKED: {phase}, psql/exec exit {result.returncode}. "
                         f"Inspect {log} privately. Quarantine this run, do not replay.")
    print("Committed guarded schema and payment checks. Private log:", log)


def restore(root, cid, schema):
    # Use the immutable container ID for every statement, including the restore.
    marker = secrets.token_hex(24)
    docker("exec", "-i", cid, "psql", "-Xq", "-v", "ON_ERROR_STOP=1", "-U", "supabase_admin",
           "-h", "/var/run/postgresql", "-p", PORT, "-d", "postgres", input=f"""
DO $$ BEGIN
 IF current_user <> 'supabase_admin' OR current_setting('server_version_num')::int / 10000 <> 17
    OR NOT (SELECT rolsuper FROM pg_roles WHERE rolname=current_user)
 THEN RAISE EXCEPTION 'Supabase PG17 bootstrap required'; END IF;
END $$;
\\getenv pass POSTGRES_PASSWORD
SET password_encryption = 'scram-sha-256';
ALTER ROLE supabase_admin PASSWORD :'pass';
CREATE DATABASE wa97c_sandbox TEMPLATE template0;
ALTER DATABASE wa97c_sandbox SET app.wa97c_run = '{marker}';
ALTER DATABASE wa97c_sandbox SET app.wa97c_disposable = 'wa97c';
ALTER DATABASE wa97c_sandbox SET app.wa_test_payments = 'off';
ALTER DATABASE wa97c_sandbox SET app.dietavity_commercial_episode_enabled = 'off';
""")
    # Stock images may trust loopback. Require SCRAM for this DB before streaming SQL.
    hba = docker("exec", cid, "psql", "-XAt", "-U", "supabase_admin", "-h", "/var/run/postgresql",
                 "-p", PORT, "-d", "postgres", "-c", "SHOW hba_file")
    require(hba in ("/etc/postgresql/pg_hba.conf", "/var/lib/postgresql/data/pg_hba.conf"),
            "unrecognized sandbox authentication file")
    docker("exec", cid, "sh", "-ec", """
        test -f "$1" && test ! -L "$1" || exit 1
        previous=$(cat "$1")
        printf '%s\\n' 'host wa97c_sandbox supabase_admin 127.0.0.1/32 scram-sha-256' "$previous" > "$1"
    """, "sh", hba)
    require(docker("exec", cid, "psql", "-XAt", "-U", "supabase_admin", "-h", "/var/run/postgresql",
                   "-p", PORT, "-d", "postgres", "-c", "SELECT pg_reload_conf()") == "t", "HBA reload")
    args = ["docker", "--context", CONTEXT, "exec", "-i", "-e", "PGREQUIREAUTH=scram-sha-256",
            cid, "psql", "-X", "-w", "-qAt", "-v", "ON_ERROR_STOP=1", "-h", "127.0.0.1",
            "-p", PORT, "-U", "supabase_admin", "-d", "wa97c_sandbox"]
    for _ in range(10):
        if subprocess.run(args + ["-c", "SELECT 1"], stdout=subprocess.DEVNULL,
                          stderr=subprocess.DEVNULL).returncode == 0:
            break
        time.sleep(1)
    else:
        raise SystemExit("BLOCKED: container-local SCRAM authentication failed")
    network = (root / "network.id").read_text()
    check_isolation(network, root.name, cid)
    restore_snapshot(root, args, marker, schema)
    check_isolation(network, root.name, cid)
    result = run(*args, input="BEGIN READ ONLY;\n" + EVIDENCE + "\nCOMMIT;")
    print(result)
    require(result == EXPECTED, "post-commit restore evidence")
    print("Database stage complete. HOLD for operator review.")


def inspect_image(reference):
    require(re.fullmatch(r"(?:public\.ecr\.aws/)?supabase/postgres@sha256:[a-f0-9]{64}", reference),
            "use a reviewed Supabase Postgres digest")
    # Docker Desktop can omit optional keys from Config. Resolve them in Python.
    image, os_type, config = inspect("image", reference, "Id Os Config")
    require(isinstance(image, str) and re.fullmatch(r"sha256:[a-f0-9]{64}", image), "invalid image ID")
    require(isinstance(config, dict), "missing image configuration")
    variables = config.get("Env")
    require(isinstance(variables, list) and all(isinstance(x, str) for x in variables),
            "invalid image environment")
    require("PGDATA=/var/lib/postgresql/data" in variables and "POSTGRES_USER=supabase_admin" in variables
            and all(x == "PG_MAJOR=17" for x in variables if x.startswith("PG_MAJOR=")),
            "expected PG17 and volume-backed PGDATA")
    volumes = config.get("Volumes")
    if volumes is None:
        volumes = {}
    require(os_type == "linux" and isinstance(volumes, dict)
            and set(volumes) <= {"/var/lib/postgresql/data"},
            "unexpected image platform or extra volumes")
    return image


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--prepare", metavar="IMAGE", help="approved local supabase/postgres@sha256:…")
    args = parser.parse_args()
    os.umask(0o077)
    preflight()
    if not args.prepare:
        print(docker("image", "ls", "--digests", "--format", "{{.Repository}}:{{.Tag}} {{.Digest}}",
                     "--filter", "reference=supabase/postgres", "--filter", "reference=public.ecr.aws/supabase/postgres"))
        return
    image = inspect_image(args.prepare)
    root = Path(tempfile.mkdtemp(prefix="wa97c.", dir="/private/tmp"))
    print("Private run directory:", root, flush=True)
    schema = export_source(root)
    tag = LABEL + "=" + root.name
    cid = create_cluster(root, image, tag)
    restore(root, cid, schema)


if __name__ == "__main__":
    main()
