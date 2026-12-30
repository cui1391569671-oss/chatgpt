"""Regression tests for server-side classification of local sync facts."""
from datetime import datetime, timedelta, timezone
from pathlib import Path
import runpy
import unittest

UTC = timezone.utc
NOW = datetime(2026, 12, 29, 7, 30, tzinfo=UTC)
MODULE = runpy.run_path(str(Path(__file__).with_name('work_automation_status.py')))
CLASSIFY = MODULE['classify_mac']
FREQUENCY = MODULE['timer_frequency']


def ago(minutes):
    return (NOW - timedelta(minutes=minutes)).isoformat()


def facts(**sync):
    return {'schemaVersion': 2, 'observedAt': ago(2),
            'sync': {'loaded': True, 'running': False, 'successLogAt': ago(5), 'errorLogAt': ago(30), **sync},
            'notification': {'markerAt': None, 'lastSubmittedAt': ago(30), 'lastSubmitFailedAt': None}}


class WorkStatusTests(unittest.TestCase):
    def test_healthy_sync_and_notification_submission_are_distinct(self):
        sync, notice = CLASSIFY(facts(intervalSeconds=300), NOW)
        self.assertEqual(sync['state'], 'success')
        self.assertEqual(sync['frequency'], '每 5 分钟')
        self.assertEqual(notice['frequency'], '每次故障一次')
        self.assertEqual(notice['state'], 'no_update')
        self.assertEqual(notice['source'], 'mac')
        self.assertEqual(notice['lastPush'], {'state': 'unknown', 'at': ago(30)})

    def test_systemd_calendar_frequency(self):
        cases = {
            '*-*-* *:*:00': '每分钟',
            'Mon..Fri *-*-* 09:00:00 Asia/Shanghai': '周一至周五 09:00',
            'Mon *-*-* 09:10:00 Asia/Shanghai': '每周一 09:10',
            'Sun *-*-* 15:00:00 Asia/Shanghai': '每周日 15:00',
            '*-*-* 18:00:00 Asia/Shanghai': '每天 18:00',
            '*-*-* *:15:00 Asia/Shanghai': '每小时 15 分',
            '*-*-* *:00/10:00': '每 10 分钟',
            'Mon,Wed,Fri *-*-* 09:00:00': '每周一、三、五 09:00',
        }
        for expression, expected in cases.items():
            self.assertEqual(FREQUENCY('{ OnCalendar='+expression+' ; next_elapse=(null) }'), expected)
        self.assertIsNone(FREQUENCY('{ OnCalendar=2027-01-01 09:00:00 ; next_elapse=(null) }'))
        self.assertIsNone(FREQUENCY('{ OnCalendar=Mon *-*-* 09:00:00 America/New_York ; next_elapse=(null) }'))

    def test_latest_failure_is_not_hidden_by_earlier_success(self):
        value = facts(errorLogAt=ago(3))
        value['notification']['lastSubmitFailedAt'] = ago(3)
        sync, notice = CLASSIFY(value, NOW)
        self.assertEqual(sync['state'], 'failure')
        self.assertEqual(notice['state'], 'failure')
        self.assertEqual(notice['lastPush']['state'], 'failure')

    def test_offline_handoff_is_unverified(self):
        value = facts()
        value['observedAt'] = ago(60)
        sync, notice = CLASSIFY(value, NOW)
        self.assertEqual(sync['state'], 'unknown')
        self.assertEqual(notice['state'], 'unknown')

    def test_explicitly_stopped_and_stalled_sync_are_faults(self):
        for value in (facts(loaded=False), facts(successLogAt=ago(20), errorLogAt=ago(30))):
            self.assertEqual(CLASSIFY(value, NOW)[0]['state'], 'failure')
        self.assertEqual(CLASSIFY(facts(successLogAt=ago(20), running=True), NOW)[0]['state'], 'running')
        self.assertEqual(CLASSIFY(facts(loaded=None), NOW)[0]['state'], 'unknown')


if __name__ == '__main__':
    unittest.main()
