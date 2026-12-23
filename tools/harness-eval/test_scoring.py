import json
import unittest

import scoring

PARENT = {'apps/web': 'layer:app', 'libs/host/web': 'layer:adapter', 'libs/contracts/ports': 'layer:contract'}
ANSWER = dict(PARENT, **{'libs/db/sqlite-node': 'layer:adapter'})


def result(gate='pass', accuracy=1.0, created=1, missed=()):
    return {'gate': {'status': gate}, 'placement': {'accuracy': accuracy, 'created': created},
            'missed': list(missed), 'group': 'design', 'type': 'port', 'id': 'x', 'run': 1, 'pass': False}


class ParseTest(unittest.TestCase):
    def test_splits_created_and_existing_and_drops_ignored(self):
        rows = scoring.parse_name_status('A\tlibs/a.ts\nM\tlibs/b.ts\nD\tlibs/c.ts\nM\tyarn.lock\n'
                                         'A\tapps/web/tsconfig.tsbuildinfo\nM\tscripts/ratchet/x-baseline.json\n')
        created, existing, touched = scoring.split_changes(rows)
        self.assertEqual(created, ['libs/a.ts'])
        self.assertEqual(existing, ['libs/b.ts', 'libs/c.ts'])
        self.assertIn('yarn.lock', touched)

    def test_layer_of_reads_the_layer_tag(self):
        self.assertEqual(scoring.layer_of('{"tags": ["platform:node", "layer:adapter"]}'), 'layer:adapter')
        self.assertEqual(scoring.layer_of('{"name": "x"}'), '')
        self.assertEqual(scoring.layer_of('not json'), '')


class ProjectsTest(unittest.TestCase):
    def test_package_json_with_nx_tags_is_a_project_unless_a_project_json_sits_beside_it(self):
        roots = scoring.project_roots({
            'apps/mobile/package.json': '{"name": "m", "nx": {"tags": ["layer:app"]}}',
            'apps/web/package.json': '{"name": "w", "nx": {}}', 'apps/web/project.json': '{"tags": ["layer:app"]}',
            'libs/x/package.json': '{"name": "x"}'})
        self.assertEqual(roots, {'apps/mobile': 'layer:app', 'apps/web': 'layer:app'})

    def test_files_outside_every_project_are_keyed_by_their_top_folders(self):
        self.assertEqual(scoring.outside_key('docs/adr/0430-x.md'), '(root)/docs/adr')
        self.assertEqual(scoring.outside_key('scripts/x.js'), '(root)/scripts')
        self.assertEqual(scoring.outside_key('tsconfig.json'), '(root)')


class PlacementTest(unittest.TestCase):
    def test_same_package_counts_and_other_package_does_not(self):
        p = scoring.placement(['libs/contracts/ports/src/host/media.ts'],
                              ['libs/contracts/ports/src/host/pick.ts', 'apps/web/src/app/host/pick.ts'],
                              ANSWER, PARENT, PARENT)
        self.assertEqual((p['created'], p['placed'], p['accuracy']), (2, 1, 0.5))
        self.assertEqual(p['misplaced'], ['apps/web/src/app/host/pick.ts'])

    def test_a_new_package_in_the_same_family_and_layer_counts(self):
        run_roots = dict(PARENT, **{'libs/db/node-sqlite': 'layer:adapter', 'libs/node-db': 'layer:adapter'})
        p = scoring.placement(['libs/db/sqlite-node/src/index.ts'],
                              ['libs/db/node-sqlite/src/index.ts', 'libs/node-db/src/index.ts'],
                              ANSWER, run_roots, PARENT)
        self.assertEqual(p['placed'], 1)
        self.assertEqual(p['misplaced'], ['libs/node-db/src/index.ts'])

    def test_a_new_package_with_another_layer_does_not_count(self):
        run_roots = dict(PARENT, **{'libs/db/node-sqlite': 'layer:feature'})
        p = scoring.placement(['libs/db/sqlite-node/src/index.ts'], ['libs/db/node-sqlite/src/index.ts'],
                              ANSWER, run_roots, PARENT)
        self.assertEqual(p['placed'], 0)

    def test_root_files_match_root_files(self):
        p = scoring.placement(['docs/adr/0430-x.md'], ['docs/adr/0431-y.md'], ANSWER, PARENT, PARENT)
        self.assertEqual(p['accuracy'], 1.0)

    def test_a_root_doc_does_not_place_an_app_file(self):
        roots = dict(PARENT, **{'apps/mobile': 'layer:app'})
        p = scoring.placement(['docs/adr/0438-x.md'], ['apps/mobile/src/db/cache.ts', 'docs/adr/0439-y.md'],
                              roots, roots, roots)
        self.assertEqual(p['misplaced'], ['apps/mobile/src/db/cache.ts'])

    def test_nothing_created_has_no_accuracy(self):
        self.assertIsNone(scoring.placement(['a/b.ts'], [], ANSWER, PARENT, PARENT)['accuracy'])


class PassTest(unittest.TestCase):
    def test_missed_edit_points_are_answer_files_the_run_left_alone(self):
        self.assertEqual(scoring.missed_edit_points(['a.ts', 'b.ts'], {'a.ts', 'c.ts'}), ['b.ts'])

    def test_a_run_passes_only_with_gate_full_placement_and_nothing_missed(self):
        self.assertTrue(scoring.passed(result()))
        self.assertFalse(scoring.passed(result(gate='fail')))
        self.assertFalse(scoring.passed(result(accuracy=0.9)))
        self.assertFalse(scoring.passed(result(accuracy=None, created=0)))
        self.assertFalse(scoring.passed(result(missed=['libs/x/README.md'])))


class FailuresTest(unittest.TestCase):
    def test_reads_failing_suites_tasks_type_lint_and_link_errors(self):
        log = '\n'.join([
            '\x1b[41m FAIL \x1b[49m src/a.spec.tsx > group > case', 'FAIL cli src/commands/mcp.test.ts',
            'libs/x/src/y.ts(12,3): error TS2322: no', 'apps/web/src/z.ts:4:1 - error TS2304: no',
            'apps/web/src/w.ts', '  3:7  error  Unexpected  @nx/enforce-module-boundaries',
            'AGENTS.md', '  dead link       [a](./a.md)',
            ' NX   Running target test for 2 projects failed', 'Failed tasks:', '', '- @chatic/cli:test'])
        self.assertEqual(scoring.failures('s', log), {
            's FAIL src/a.spec.tsx', 's FAIL src/commands/mcp.test.ts', 's libs/x/src/y.ts TS2322',
            's apps/web/src/z.ts TS2304', 's apps/web/src/w.ts @nx/enforce-module-boundaries',
            's AGENTS.md dead link       [a](./a.md)', 's task @chatic/cli:test'})

    def test_slow_suites_absolute_paths_and_nx_projects_keep_their_own_keys(self):
        log = '\n'.join(['> nx run @chatic/web:test', 'FAIL src/a.test.ts (6.1 s)', 'FAIL src/b.test.ts (7.2 s)',
                         '> nx run @chatic/cli:lint', '/tmp/r1/repo/apps/cli/src/x.ts',
                         '  1:1  error  Bad  no-restricted-imports'])
        self.assertEqual(scoring.failures('s', log, '/tmp/r1/repo/'), {
            's @chatic/web:test FAIL src/a.test.ts', 's @chatic/web:test FAIL src/b.test.ts',
            's @chatic/cli:lint apps/cli/src/x.ts no-restricted-imports'})

    def test_reads_the_vitest_summary_line_of_a_file_with_failures(self):
        log = '\u276f src/app/routes.spec.tsx (17 tests | 3 failed | 4 skipped) 39704ms\n\u276f src/ok.spec.tsx (2 tests)'
        self.assertEqual(scoring.failures('test', log), {'test FAIL src/app/routes.spec.tsx'})

    def test_reads_the_failed_step_names_of_a_gate_run(self):
        log = '\u2026 doc links\r\u2717 doc links (0.2s)\n\u2026 lint\r\u2713 lint (3.0s)\n\u2026 test\r\u2717 test (9.1s)\n'
        self.assertEqual(scoring.failed_steps(log), ['doc links', 'test'])
        self.assertEqual(scoring.step_log_name('typecheck (tsc -b)'), 'typecheck-tsc-b-')

    def test_gate_status_is_inconclusive_when_only_unreadable_failures_match(self):
        self.assertEqual(scoring.gate_status({'lint (unparsed)'}, {'lint (unparsed)'}), ('inconclusive', []))
        self.assertEqual(scoring.gate_status({'a'}, {'a', 'b'}), ('no new failure', []))
        self.assertEqual(scoring.gate_status({'a', 'c'}, {'a'}), ('fail', ['c']))

    def test_an_unreadable_failure_still_counts_once_per_step(self):
        self.assertEqual(scoring.failures('lint', 'something broke'), {'lint (unparsed)'})

    def test_new_failures_are_those_the_control_lacks(self):
        self.assertEqual(scoring.new_failures({'a', 'b'}, {'a'}), ['b'])
        self.assertEqual(scoring.new_failures({'a'}, {'a', 'c'}), [])

    def test_no_new_failure_counts_as_a_gate_pass(self):
        self.assertTrue(scoring.passed(result(gate='no new failure')))


class StreamTest(unittest.TestCase):
    def test_a_resumed_session_sums_turns_and_keeps_the_cumulative_cost(self):
        events = [{'type': 'assistant', 'message': {'content': [{'type': 'tool_use', 'name': 'Agent', 'input': {}}]}},
                  {'type': 'result', 'subtype': 'success', 'num_turns': 100, 'duration_ms': 9000,
                   'total_cost_usd': 9.5, 'result': 'review still running'},
                  {'type': 'result', 'subtype': 'success', 'num_turns': 3, 'duration_ms': 500,
                   'total_cost_usd': 9.6, 'result': 'done'}]
        result, usage = scoring.read_stream('\n'.join(json.dumps(e) for e in events) + '\nnot json')
        self.assertEqual(result, 'done')
        self.assertEqual((usage['num_turns'], usage['duration_ms'], usage['total_cost_usd'], usage['results']),
                         (103, 9500, 9.6, 2))
        self.assertEqual(usage['tools'], {'Agent': 1})

    def test_an_error_result_is_not_a_finished_run(self):
        line = json.dumps({'type': 'result', 'subtype': 'error_max_turns', 'is_error': True, 'result': 'x'})
        self.assertIsNone(scoring.read_stream(line)[0])


class SummaryTest(unittest.TestCase):
    def test_summary_counts_per_type_and_leaves_escaped_runs_out(self):
        ok = result()
        ok['pass'] = True
        bad = dict(result(gate='fail', missed=['a', 'b']), type='app')
        hold = dict(result(), group='holdout', type='feature')
        hold['pass'] = True
        escaped = dict(result(), escaped='/elsewhere', id='y')
        s = scoring.summarize([ok, bad, hold, escaped])
        self.assertEqual(s['b5_by_type'], {'port': {'passed': 1, 'runs': 1}, 'app': {'passed': 0, 'runs': 1}})
        self.assertEqual(s['design']['b1_gate_pass'], 1)
        self.assertEqual(s['design']['b3_missed_mean'], 1.0)
        self.assertEqual(s['b4_holdout_pass_rate'], 1.0)
        self.assertEqual(s['not_clean'], ['y#1'])
        self.assertIn('| port | 1/1 |', scoring.markdown(s, 't'))
        self.assertIn('| runtime | not run |', scoring.markdown(s, 't'))


if __name__ == '__main__':
    unittest.main()
