"""Regression tests for server-side classification of local sync facts."""
from datetime import datetime, timedelta, timezone
from pathlib import Path
import runpy
import unittest

UTC = timezone.utc
NOW = datetime(2026, 12, 29, 7, 30, tzinfo=UTC)
CLASSIFY = runpy.run_path(str(Path(__file__).with_name('work_automation_status.py')))['classify_mac']


def ago(minutes):
    return (NOW - timedelta(minutes=minutes)).isoformat()


def facts(**sync):
    return {'schemaVersion': 2, 'observedAt': ago(2),
            'sync': {'loaded': True, 'running': False, 'successLogAt': ago(5), 'errorLogAt': ago(30), **sync},
            'notification': {'markerAt': None, 'lastSubmittedAt': ago(30), 'lastSubmitFailedAt': None}}


class WorkStatusTests(unittest.TestCase):
    def test_healthy_sync_and_notification_submission_are_distinct(self):
        sync, notice = CLASSIFY(facts(), NOW)
        self.assertEqual(sync['state'], 'success')
        self.assertEqual(notice['state'], 'no_update')
        self.assertEqual(notice['source'], 'mac')
        self.assertEqual(notice['lastPush'], {'state': 'unknown', 'at': ago(30)})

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
