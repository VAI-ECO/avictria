#!/usr/bin/env python3
"""Test only a newly-created disposable PostgreSQL cluster, never a supplied DB."""
from pathlib import Path
from datetime import datetime, timezone
import hashlib
import json
import shutil
import subprocess
import tempfile


def main():
    task_root = Path(__file__).resolve().parents[2]
    for executable in ('initdb', 'pg_ctl', 'psql'):
        if not shutil.which(executable):
            raise SystemExit(f'BLOCKED: {executable} is required for disposable PostgreSQL tests')
    with tempfile.TemporaryDirectory(prefix='avictria-schema-test-') as temporary:
        test_root = Path(temporary)
        data = test_root / 'data'
        socket = test_root / 'socket'
        socket.mkdir()
        log = test_root / 'postgres.log'
        started = False
        try:
            subprocess.run(['initdb', '-D', str(data), '-A', 'trust', '--no-locale', '--encoding=UTF8'], check=True, capture_output=True, text=True)
            subprocess.run(['pg_ctl', '-D', str(data), '-l', str(log), '-o', f"-k {socket} -h '' -p 55997", 'start'], check=True, capture_output=True, text=True)
            started = True
            command = ['psql', '-X', '-h', str(socket), '-p', '55997', '-d', 'postgres', '-v', 'ON_ERROR_STOP=1']
            subprocess.run(command + ['-c', "create role anon nologin; create role authenticated nologin; create role service_role nologin bypassrls; create schema auth; create table auth.users(id uuid primary key);"], check=True, capture_output=True, text=True)
            subprocess.run(command + ['-f', str(task_root / 'supabase' / 'schema.sql')], check=True, capture_output=True, text=True)
            result = subprocess.run(command + ['-f', str(task_root / 'supabase' / 'tests' / 'foundation.sql')], check=True, capture_output=True, text=True)
            print(result.stderr.strip())
            sql_test = (task_root / 'supabase' / 'tests' / 'foundation.sql').read_text()
            evidence = {
                'status': 'passed',
                'checked_at': datetime.now(timezone.utc).isoformat(),
                'scope': 'disposable PostgreSQL cluster only; mock Supabase roles/auth.users',
                'configured_supabase_project_contacted': False,
                'contract_assertions': sql_test.count('select pg_temp.expect_error(') + sql_test.count('select pg_temp.assert_true('),
                'state_assertions': sql_test.count('select pg_temp.assert_true('),
                'expected_denials': sql_test.count('select pg_temp.expect_error('),
                'schema_sha256': hashlib.sha256((task_root / 'supabase' / 'schema.sql').read_bytes()).hexdigest(),
                'test_sha256': hashlib.sha256((task_root / 'supabase' / 'tests' / 'foundation.sql').read_bytes()).hexdigest(),
                'postgres_version': subprocess.check_output(['initdb', '--version'], text=True).strip(),
                'notices': result.stderr.strip().splitlines(),
            }
            (task_root / 'supabase' / 'tests' / 'last-run.json').write_text(json.dumps(evidence, indent=2) + '\n')
            print('PASS disposable PostgreSQL 17 foundation contract tests; no configured Supabase project contacted')
        except subprocess.CalledProcessError as error:
            print(error.stdout or '')
            print(error.stderr or '')
            if log.exists():
                print(log.read_text())
            raise
        finally:
            if started:
                subprocess.run(['pg_ctl', '-D', str(data), '-m', 'fast', 'stop'], check=True, capture_output=True, text=True)


if __name__ == '__main__':
    main()
