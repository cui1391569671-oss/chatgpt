"""Read only operational results for the user's work automations.

No task contents, recipients, message IDs, credentials or journal text leave this module.
"""
from datetime import datetime, timedelta, timezone
import json
from pathlib import Path
import re
import runpy
import subprocess

TZ = timezone(timedelta(hours=8))
UTC = timezone.utc
HANDOFF = Path('/root/project-dashboard-collector/mac-work-status.json')
WORKTIME = Path('/opt/teambition-worktime')
WEEKLY = Path('/root/task-overdue-monitor')
MAC_ROWS = (
    ('calendar-sync', '钉钉日历同步', 'sync'),
    ('calendar-alert', '日历同步失败提醒', 'push'),
)
JOBS = (
    ('task-completion', '完成通知', 'ai-task-completion', 'push'),
    ('task-overdue', '延期催办', 'task-overdue-ai', 'push'),
    ('weekly-issues', '每周问题提醒', 'weekly-project-issues', 'push'),
    ('worktime-reminder', '周一工时提醒', 'teambition-worktime-reminder', 'push'),
    ('worktime-confirmation', '每周工时确认推送', 'teambition-worktime-confirmation', 'push'),
    ('weekly-report', '每周周报推送', 'teambition-weekly-report', 'push'),
    ('worktime-submit', '项目工时自动登记', 'teambition-worktime', 'submit'),
    ('pm012-overdue', 'PM012 延期催办', 'task-overdue-pm012', 'push'),
    ('dashboard-collector', '工作台数据采集', 'project-dashboard-collector', 'collection'),
)
STATES = {'success', 'failure', 'no_update', 'unknown', 'inactive', 'scheduled', 'running'}


def stamp(value):
    return value.astimezone(UTC).isoformat() if value else None


def parse_systemd(value):
    # The configured server timers and timestamps are in Asia/Shanghai.
    match = re.search(r'\d{4}-\d{2}-\d{2} \d{2}:\d{2}:\d{2}', value or '')
    return datetime.fromisoformat(match[0]).replace(tzinfo=TZ) if match else None


def properties(unit, keys):
    raw = subprocess.check_output(['systemctl', 'show', unit, *[arg for key in keys for arg in ('-p', key)]], text=True, timeout=10)
    return dict(line.split('=', 1) for line in raw.splitlines() if '=' in line)


def journal(unit, start, end, grep=None):
    if not start or not end or start > end:
        return ''
    args = ['journalctl', '-u', unit, '--since', start.strftime('%Y-%m-%d %H:%M:%S'),
            '--until', end.strftime('%Y-%m-%d %H:%M:%S'), '--no-pager', '-o', 'cat']
    if grep:
        args.extend(['--grep', grep])
    return subprocess.check_output(args, text=True, timeout=15)


def receipt_status(directory):
    """A response from an asynchronous sender is not itself proof of delivery."""
    try:
        files = list(directory.glob('*.delivery.json'))
        if not files:
            return None
        latest = max(files, key=lambda file: file.stat().st_mtime)
        at = datetime.fromtimestamp(latest.stat().st_mtime, UTC)
        receipt = json.loads(latest.read_text())
        status = receipt.get('status')
        state = {'delivered': 'success', 'failed': 'failure'}.get(status, 'unknown')
        return {'state': state, 'at': stamp(at)}
    except (OSError, ValueError, TypeError):
        return None


def latest_journal_delivery(unit, now):
    # Search only verified delivery markers. Results are reduced to a timestamp.
    try:
        result = subprocess.run(['journalctl', '-u', unit, '--since', '30 days ago', '--grep', '已投递|: delivered$',
                                 '-n', '1', '-o', 'json', '--no-pager'], text=True, capture_output=True, timeout=15)
        if result.returncode or not result.stdout.strip():
            return None
        record = json.loads(result.stdout.splitlines()[-1])
        at = datetime.fromtimestamp(int(record['__REALTIME_TIMESTAMP']) / 1_000_000, UTC)
        return {'state': 'success', 'at': stamp(at)} if at <= now else None
    except (OSError, ValueError, KeyError, subprocess.SubprocessError):
        return None


def result_state(key, log, successful):
    if not successful:
        return 'failure'
    if key == 'task-completion':
        return 'success' if '已投递' in log else 'no_update' if log.strip() else 'unknown'
    if key in ('task-overdue', 'pm012-overdue'):
        if '已投递' in log:
            return 'success'
        if re.search(r'符合延期条件且已填负责人\s+0\s+条', log) or '已发送记录' in log or '已有发送记录' in log:
            return 'no_update'
        return 'unknown'
    if key == 'weekly-issues':
        if '已投递' in log or '已核验历史投递' in log:
            return 'success'
        return 'no_update' if re.search(r'合计\s+0\s+条未关闭问题', log) else 'unknown'
    if key == 'worktime-reminder':
        return 'success' if re.search(r': delivered\b', log) else 'unknown'
    if key in ('worktime-confirmation', 'weekly-report'):
        return 'no_update' if '周报任务已完成，跳过推送' in log else 'unknown'
    if key == 'dashboard-collector':
        return 'success' if 'Stored: true' in log else 'unknown'
    if key == 'worktime-submit':
        if '已登记' in log:
            return 'success'
        return 'no_update' if '跳过' in log else 'unknown'
    return 'unknown'



WEEKDAYS = {'Mon': '一', 'Tue': '二', 'Wed': '三', 'Thu': '四', 'Fri': '五', 'Sat': '六', 'Sun': '日'}


def calendar_frequency(expression):
    """Format the recurring systemd calendar expressions used by work jobs."""
    parts = expression.split()
    if parts and parts[-1] in ('Asia/Shanghai', 'CST'):
        parts.pop()
    if len(parts) not in (2, 3) or parts[-2] != '*-*-*':
        return None
    time = parts[-1]
    hour, minute, second = (time.split(':') + ['', ''])[:3]
    if second != '00':
        return None
    if len(parts) == 2 and hour == '*':
        if minute == '*':
            return '每分钟'
        if re.fullmatch(r'\d{2}', minute):
            return f'每小时 {int(minute)} 分'
        interval = re.fullmatch(r'00/(\d+)', minute)
        if interval and int(interval[1]) > 0:
            return f'每 {int(interval[1])} 分钟'
    elif re.fullmatch(r'\d{2}:\d{2}:00', time):
        if len(parts) == 2:
            return f'每天 {hour}:{minute}'
        days = parts[0]
        if days in WEEKDAYS:
            return f'每周{WEEKDAYS[days]} {hour}:{minute}'
        bounds = days.split('..')
        if len(bounds) == 2 and all(day in WEEKDAYS for day in bounds):
            return f'周{WEEKDAYS[bounds[0]]}至周{WEEKDAYS[bounds[1]]} {hour}:{minute}'
        selected = days.split(',')
        if all(day in WEEKDAYS for day in selected):
            return f'每周{"、".join(WEEKDAYS[day] for day in selected)} {hour}:{minute}'
    return None


def timer_frequency(raw):
    expressions = re.findall(r'OnCalendar=([^;]+?)\s*;', raw or '')
    frequencies = [calendar_frequency(item.strip()) for item in expressions]
    return '；'.join(frequencies) if frequencies and all(frequencies) else None


def interval_frequency(seconds):
    if type(seconds) is not int or seconds <= 0:
        return None
    if seconds % 3600 == 0:
        return f'每 {seconds // 3600} 小时'
    if seconds % 60 == 0:
        return f'每 {seconds // 60} 分钟'
    return f'每 {seconds} 秒'

def read_job(key, label, unit, kind, now):
    row = {'id': key, 'label': label, 'source': 'aliyun', 'kind': kind, 'state': 'unknown', 'at': None, 'nextAt': None}
    try:
        timer = properties(unit + '.timer', ['UnitFileState', 'ActiveState', 'LastTriggerUSec', 'NextElapseUSecRealtime', 'TimersCalendar'])
        svc = properties(unit + '.service', ['Result', 'ExecMainStatus', 'ExecMainStartTimestamp', 'ExecMainExitTimestamp', 'ActiveState'])
        triggered = parse_systemd(timer.get('LastTriggerUSec'))
        next_at = parse_systemd(timer.get('NextElapseUSecRealtime'))
        start = parse_systemd(svc.get('ExecMainStartTimestamp'))
        end = parse_systemd(svc.get('ExecMainExitTimestamp'))
        row['nextAt'] = stamp(next_at)
        frequency = timer_frequency(timer.get('TimersCalendar'))
        if frequency:
            row['frequency'] = frequency
            if key == 'task-completion':
                row['frequency'] += '检查'
            elif key == 'worktime-submit':
                row['frequency'] += '（法定工作日登记）'
        if kind == 'push':
            if key == 'worktime-confirmation':
                row['lastPush'] = receipt_status(WORKTIME / 'worktime-confirmations')
            elif key == 'weekly-report':
                row['lastPush'] = receipt_status(WORKTIME / 'reports')
            else:
                row['lastPush'] = latest_journal_delivery(unit + '.service', now)
        if timer.get('UnitFileState') in ('disabled', 'masked'):
            row['state'] = 'inactive'
        elif timer.get('ActiveState') != 'active':
            row['state'] = 'failure'
        elif not triggered:
            row['state'] = 'scheduled'
        elif not start or abs((start - triggered).total_seconds()) > 30:
            # A manual test after the scheduled run must not be shown as that run.
            row['at'] = stamp(triggered)
        elif svc.get('ActiveState') in ('activating', 'active') and (not end or end < start):
            row.update(state='running', at=stamp(start))
        elif end and end >= start:
            successful = svc.get('Result') == 'success' and svc.get('ExecMainStatus') == '0'
            log = journal(unit + '.service', start, end + timedelta(seconds=2)) if successful else ''
            state = result_state(key, log, successful)
            if key == 'weekly-issues' and (WEEKLY / 'weekly_delivery.py').exists():
                summary = runpy.run_path(str(WEEKLY / 'weekly_delivery.py'))['run_status'](WEEKLY, start)
                if summary is not None:
                    state = summary['state']
                    if state == 'success':
                        row['lastPush'] = {'state': 'success', 'at': summary['at']}
            receipt = row.get('lastPush')
            if successful and key in ('worktime-confirmation', 'weekly-report') and receipt:
                receipt_at = datetime.fromisoformat(receipt['at'])
                # Reconciled delivery is valid for the week of this scheduled attempt.
                if start - timedelta(minutes=2) <= receipt_at <= now and state != 'no_update':
                    state = receipt['state']
            if kind == 'push' and state == 'success' and not row.get('lastPush'):
                row['lastPush'] = {'state': 'success', 'at': stamp(end)}
            row.update(state=state, at=stamp(end))
    except (OSError, ValueError, TypeError, subprocess.SubprocessError):
        pass
    return row


def fact_time(value, observed):
    if value is None:
        return None
    try:
        parsed = datetime.fromisoformat(value)
        if parsed.tzinfo is not None and parsed <= observed + timedelta(minutes=2):
            return parsed
    except (ValueError, TypeError):
        pass
    return None


def classify_mac(value, now):
    """Classify a raw local report on the cloud, preserving uncertainty."""
    observed = fact_time(value.get('observedAt'), now)
    sync = value.get('sync', {})
    notice = value.get('notification', {})
    if not observed or not isinstance(sync, dict) or not isinstance(notice, dict):
        return None
    fresh = timedelta(minutes=-2) <= now - observed <= timedelta(minutes=45)
    success = fact_time(sync.get('successLogAt'), observed)
    error = fact_time(sync.get('errorLogAt'), observed)
    recent = max(filter(None, (success, error)), default=None)
    state = 'unknown'
    if fresh:
        if sync.get('loaded') is False or (error and (not success or error > success)):
            state = 'failure'
        elif sync.get('loaded') is True:
            if success and observed - success <= timedelta(minutes=15):
                state = 'success'
            elif sync.get('running') is True:
                state = 'running'
            elif sync.get('running') is False:
                state = 'failure'
    submitted = fact_time(notice.get('lastSubmittedAt'), observed)
    rejected = fact_time(notice.get('lastSubmitFailedAt'), observed)
    marker = fact_time(notice.get('markerAt'), observed)
    last_push = None
    if rejected and (not submitted or rejected > submitted):
        last_push = {'state': 'failure', 'at': stamp(rejected)}
    elif submitted:
        # Notification Center accepted the request but reading it is not verifiable.
        last_push = {'state': 'unknown', 'at': stamp(submitted)}
    alert = 'unknown'
    if fresh and state == 'success' and not marker:
        alert = 'no_update'
    elif fresh and state == 'failure' and last_push and last_push['state'] == 'failure' and error and rejected >= error - timedelta(seconds=5):
        alert = 'failure'
    return [
        {'id': 'calendar-sync', 'label': MAC_ROWS[0][1], 'source': 'mac', 'kind': 'sync',
         'state': state, 'at': stamp(recent), 'nextAt': None, 'frequency': interval_frequency(sync.get('intervalSeconds'))},
        {'id': 'calendar-alert', 'label': MAC_ROWS[1][1], 'source': 'mac', 'kind': 'push',
         'state': alert, 'at': stamp(recent), 'nextAt': None, 'lastPush': last_push, 'frequency': '每次故障一次'},
    ]


def read_mac(now, path=HANDOFF):
    source = {}
    try:
        value = json.loads(path.read_text())
        if value.get('schemaVersion') == 2:
            classified = classify_mac(value, now)
            if classified is not None:
                return classified
        at = datetime.fromisoformat(value['observedAt'])
        if timedelta(minutes=-2) <= now - at <= timedelta(minutes=45):
            for item in value['jobs']:
                if not isinstance(item, dict) or item.get('id') not in {key for key, _, _ in MAC_ROWS} or item.get('state') not in STATES:
                    continue
                try:
                    for key in ('at','nextAt'):
                        if item.get(key) is not None:
                            parsed = datetime.fromisoformat(item[key])
                            if parsed.tzinfo is None:
                                raise ValueError('Timestamp has no timezone')
                    source[item['id']]=item
                except (ValueError, TypeError):
                    continue
    except (OSError, KeyError, TypeError, ValueError):
        pass
    result = []
    for key, label, kind in MAC_ROWS:
        item = source.get(key, {})
        result.append({'id': key, 'label': label, 'source': 'codex' if key == 'calendar-alert' else 'mac',
                       'kind': kind, 'state': item.get('state', 'unknown'), 'at': item.get('at'), 'nextAt': item.get('nextAt')})
    return result


def collect_work_automations(now=None):
    now = now or datetime.now(UTC)
    return [read_job(*job, now) for job in JOBS] + read_mac(now)


if __name__ == '__main__':
    now = datetime.now(UTC)
    print(json.dumps({'observedAt': stamp(now), 'automations': collect_work_automations(now)}, ensure_ascii=False))
