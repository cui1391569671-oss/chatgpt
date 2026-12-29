"""Read local work sync status and optionally hand off only status metadata to the existing server."""
import argparse
from datetime import datetime, timedelta, timezone
import json
import os
from pathlib import Path
import subprocess

UTC = timezone.utc
TZ = timezone(timedelta(hours=8))
HOME = Path.home()
LOGS = HOME / '.config/dida-calendar-sync/runtime/.sync'
CHAT = HOME / 'Documents/ChatGPT/嘀嗒清单同步/.sync/chat-alert-state.json'
REMOTE = 'umask 077; f=$(mktemp /root/project-dashboard-collector/mac-work-status.XXXXXX) && cat > "$f" && mv -f "$f" /root/project-dashboard-collector/mac-work-status.json'


def modified(path):
    try:
        return datetime.fromtimestamp(path.stat().st_mtime, UTC)
    except OSError:
        return None


def stamp(value):
    return value.astimezone(UTC).isoformat() if value else None


def sync_state(now):
    success = modified(LOGS / 'launchd.log')
    error = modified(LOGS / 'launchd-error.log')
    recent = max(filter(None, (success, error)), default=None)
    try:
        running = subprocess.run(['/bin/launchctl', 'print', f'gui/{os.getuid()}/com.dida.dingtalk-calendar-sync'],
                                 capture_output=True, text=True, timeout=10)
    except (OSError, subprocess.SubprocessError):
        return {'id': 'calendar-sync', 'state': 'unknown', 'at': stamp(recent), 'nextAt': None}
    if running.returncode:
        state = 'failure'
    elif not recent or now - recent > timedelta(minutes=15):
        state = 'unknown'
    elif error and (not success or error > success):
        state = 'failure'
    elif success and now - success <= timedelta(minutes=15):
        state = 'success'
    else:
        state = 'unknown'
    return {'id': 'calendar-sync', 'state': state, 'at': stamp(recent), 'nextAt': None}


def alert_state(now):
    # This file is written by the existing heartbeat, not by the monitor.
    # An incident record cannot prove a desktop or chat notification was seen.
    try:
        data = json.loads(CHAT.read_text())
        checked = datetime.strptime(data['lastCheckedDate'], '%Y-%m-%d').replace(tzinfo=TZ)
        # A skipped day or delayed heartbeat remains unverified.
        today = now.astimezone(TZ).date()
        reported_today = any(isinstance(data.get(key),str) and data[key].startswith(today.isoformat()) for key in ('lastReportedFailure','lastConfirmedRecovery'))
        state = 'no_update' if data.get('status') == 'healthy' and checked.date() == today and not data.get('activeIncident') and not reported_today else 'unknown'
        at = modified(CHAT)
    except (OSError, ValueError, KeyError, TypeError):
        state, at = 'unknown', None
    return {'id': 'calendar-alert', 'state': state, 'at': stamp(at), 'nextAt': None}


def collect():
    now = datetime.now(UTC)
    return {'observedAt': stamp(now), 'jobs': [sync_state(now), alert_state(now)]}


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
