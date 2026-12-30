"""Relay local operating facts; the cloud collector determines all monitoring states."""
import argparse
from datetime import datetime, timezone
import json
import os
import re
from pathlib import Path
import subprocess

UTC = timezone.utc
HOME = Path.home()
LOGS = HOME / '.config/dida-calendar-sync/runtime/.sync'
REMOTE = 'umask 077; f=$(mktemp /root/project-dashboard-collector/mac-work-status.XXXXXX) && cat > "$f" && mv -f "$f" /root/project-dashboard-collector/mac-work-status.json'


def modified(path):
    try:
        return datetime.fromtimestamp(path.stat().st_mtime, UTC)
    except OSError:
        return None


def stamp(value):
    return value.astimezone(UTC).isoformat() if value else None


def launch_facts():
    try:
        result = subprocess.run(['/bin/launchctl', 'print', f'gui/{os.getuid()}/com.dida.dingtalk-calendar-sync'],
                                capture_output=True, text=True, timeout=10)
    except (OSError, subprocess.SubprocessError):
        return {'loaded': None, 'running': None}
    if result.returncode:
        missing = 'Could not find service' in result.stderr or 'Could not find service' in result.stdout
        return {'loaded': False if missing else None, 'running': None}
    running = re.search(r'^\s*state = running\s*$', result.stdout, re.MULTILINE) is not None
    interval = re.search(r'^\s*run interval = (\d+) seconds\s*$', result.stdout, re.MULTILINE)
    return {'loaded': True, 'running': running, 'intervalSeconds': int(interval[1]) if interval else None}


def notification_facts():
    # Export only timestamps of the existing notification wrapper's own markers.
    submitted = failed = None
    try:
        with (LOGS / 'launchd-error.log').open('rb') as handle:
            handle.seek(max(0, handle.seek(0, os.SEEK_END) - 65536))
            lines = handle.read().decode('utf-8', errors='replace').splitlines()
        for line in lines:
            match = re.fullmatch(r'(\d{4}-\d{2}-\d{2} \d{2}:\d{2}:\d{2} [+-]\d{4}) (已向 macOS 提交同步失败通知|提交通知失败，将在下一轮重试)', line)
            if not match:
                continue
            at = datetime.strptime(match[1], '%Y-%m-%d %H:%M:%S %z')
            if match[2] == '已向 macOS 提交同步失败通知':
                submitted = at
            else:
                failed = at
    except (OSError, ValueError):
        pass
    marker = modified(LOGS / 'failure-notified')
    if marker and (not submitted or marker > submitted):
        submitted = marker
    return {'markerAt': stamp(marker), 'lastSubmittedAt': stamp(submitted), 'lastSubmitFailedAt': stamp(failed)}


def collect():
    now = datetime.now(UTC)
    return {'schemaVersion': 2, 'observedAt': stamp(now),
            'sync': {**launch_facts(), 'successLogAt': stamp(modified(LOGS / 'launchd.log')),
                     'errorLogAt': stamp(modified(LOGS / 'launchd-error.log'))},
            'notification': notification_facts()}


if __name__ == '__main__':
    parser = argparse.ArgumentParser()
    parser.add_argument('--host')
    parser.add_argument('--identity', type=Path)
    args = parser.parse_args()
    data = json.dumps(collect(), ensure_ascii=False)
    if args.host and args.identity:
        subprocess.run(['/usr/bin/ssh', '-i', str(args.identity), '-o', 'BatchMode=yes', '-o', 'ConnectTimeout=10',
                        args.host, REMOTE], input=data, text=True, check=True, timeout=25)
    else:
        print(data)
