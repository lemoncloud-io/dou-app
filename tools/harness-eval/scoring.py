import json, posixpath, re

TYPES = ['port', 'adapter', 'runtime', 'feature', 'app']
IGNORED_FILES = {'yarn.lock'}
IGNORED_SUFFIXES = ('.tsbuildinfo',)
IGNORED_PREFIXES = ('scripts/ratchet/',)


ANSI = re.compile(r'\x1b\[[0-9;]*m')
TS_ERROR = re.compile(r'([\w./@-]+\.\w+)[(:]\d+[,:]\d+\)?:? -? ?error (TS\d+)')
LINT_ERROR = re.compile(r'^\s+\d+:\d+\s+error\s+.*?\s(\S+)$')
TEST_FILE = re.compile(r'(\S+\.(?:test|spec)\.[cm]?[jt]sx?)')
NX_TASK = re.compile(r'> nx run (\S+)')
STEP_MARK = re.compile(r'(?:^|\r)\u2717 (.+?) \(\d', re.M)
GATE_PASS = ('pass', 'no new failure')


def read_stream(text):
    result, usage, tools = None, {'total_cost_usd': 0, 'duration_ms': 0, 'num_turns': 0, 'results': 0}, {}
    for line in text.splitlines():
        try:
            ev = json.loads(line)
        except ValueError:
            continue
        if ev.get('type') == 'assistant':
            for block in ev.get('message', {}).get('content', []):
                if block.get('type') == 'tool_use':
                    tools[block['name']] = tools.get(block['name'], 0) + 1
        if ev.get('type') == 'result':
            usage['results'] += 1
            usage['total_cost_usd'] = max(usage['total_cost_usd'], ev.get('total_cost_usd') or 0)
            usage['duration_ms'] += ev.get('duration_ms') or 0
            usage['num_turns'] += ev.get('num_turns') or 0
            result = None if ev.get('is_error') or ev.get('subtype') != 'success' else ev.get('result') or ''
    usage['tools'] = dict(sorted(tools.items()))
    usage['said_limit'] = bool(result and re.search(r'usage limit', result, re.I))
    return result, usage


def failed_steps(log):
    return STEP_MARK.findall(log)


def step_log_name(step):
    return re.sub(r'\W+', '-', step)


def failures(step, log, root=''):
    found, current, tasks, task = set(), '', False, ''
    if root:
        log = log.replace(root.rstrip('/') + '/', '')
    for raw in log.splitlines():
        line = ANSI.sub('', raw).rstrip()
        stripped = line.strip()
        if match := NX_TASK.search(line):
            task = match.group(1).rstrip(':') + ' '
        if 'Failed tasks:' in line:
            tasks = True
            continue
        if tasks and stripped.startswith('- '):
            found.add(f'{step} task {stripped[2:].split()[0]}')
            continue
        if tasks and not stripped:
            continue
        tasks = False
        if (stripped.startswith('\u276f ') and re.search(r'\| \d+ failed', stripped)) or stripped.startswith('FAIL '):
            rest = stripped.split(' ', 1)[1]
            hit = TEST_FILE.search(rest)
            found.add(f"{step} {task}FAIL {hit.group(1) if hit else rest.split(' > ')[0].split()[-1]}")
        elif match := TS_ERROR.search(line):
            found.add(f'{step} {task}{match.group(1)} {match.group(2)}')
        elif match := LINT_ERROR.match(line):
            found.add(f'{step} {task}{current} {match.group(1)}')
        elif stripped.startswith('dead link'):
            found.add(f'{step} {current} {stripped}')
        elif line and not line[0].isspace() and re.fullmatch(r'[\w./@-]+\.\w+', stripped):
            current = stripped
    return found or {f'{step} (unparsed)'}


def new_failures(run, control):
    return sorted(set(run) - set(control))


def gate_status(run, control):
    fresh = new_failures(run, control)
    if fresh:
        return 'fail', fresh
    if any(key.endswith('(unparsed)') for key in run):
        return 'inconclusive', []
    return 'no new failure', []


def ignored(path):
    return path in IGNORED_FILES or path.endswith(IGNORED_SUFFIXES) or path.startswith(IGNORED_PREFIXES)


def parse_name_status(text):
    rows = []
    for line in text.splitlines():
        parts = line.split('\t')
        if len(parts) >= 2:
            rows.append((parts[0][0], parts[-1]))
    return rows


def split_changes(rows):
    created = sorted(p for s, p in rows if s == 'A' and not ignored(p))
    existing = sorted(p for s, p in rows if s in 'MD' and not ignored(p))
    touched = {p for _, p in rows}
    return created, existing, touched


def layer_of(project_json):
    try:
        data = json.loads(project_json)
    except ValueError:
        return ''
    tags = data.get('tags') or (data.get('nx') or {}).get('tags') or []
    return next((t for t in tags if t.startswith('layer:')), '')


def project_roots(manifests):
    roots = {}
    for path, text in manifests.items():
        folder, name = posixpath.split(path)
        if name == 'project.json':
            roots[folder] = layer_of(text)
        elif name == 'package.json' and folder and posixpath.join(folder, 'project.json') not in manifests:
            try:
                is_nx = 'nx' in json.loads(text)
            except ValueError:
                is_nx = False
            if is_nx:
                roots[folder] = layer_of(text)
    return roots


def project_of(path, roots):
    d = posixpath.dirname(path)
    while d:
        if d in roots:
            return d
        d = posixpath.dirname(d)
    return ''


def outside_key(path):
    parts = posixpath.dirname(path).split('/')
    return '(root)/' + '/'.join(parts[:2]) if parts[0] else '(root)'


def placement(answer_created, run_created, answer_roots, run_roots, parent_roots):
    def key(path, roots):
        root = project_of(path, roots)
        return (root, roots[root]) if root else (outside_key(path), '')

    exact = {key(p, answer_roots) for p in answer_created}
    families = {(posixpath.dirname(r), layer) for r, layer in exact if r in answer_roots and r not in parent_roots}
    placed, misplaced = [], []
    for path in run_created:
        root, layer = key(path, run_roots)
        new_project = root in run_roots and root not in parent_roots
        hit = (root, layer) in exact or (new_project and (posixpath.dirname(root), layer) in families)
        (placed if hit else misplaced).append(path)
    total = len(run_created)
    return {
        'created': total,
        'placed': len(placed),
        'accuracy': round(len(placed) / total, 3) if total else None,
        'misplaced': misplaced,
        'answer_packages': sorted(f'{r} {layer}'.strip() for r, layer in exact),
    }


def missed_edit_points(answer_existing, run_touched):
    return [p for p in answer_existing if p not in run_touched]


def passed(result):
    return (result['gate']['status'] in GATE_PASS and result['placement']['accuracy'] == 1.0
            and not result['missed'])


def _mean(values):
    values = [v for v in values if v is not None]
    return round(sum(values) / len(values), 3) if values else None


def _block(rows):
    return {
        'runs': len(rows),
        'b1_gate_pass': sum(r['gate']['status'] in GATE_PASS for r in rows),
        'b1_inconclusive': sum(r['gate']['status'] == 'inconclusive' for r in rows),
        'b2_placement': _mean([r['placement']['accuracy'] if r['placement']['created'] else 0 for r in rows]),
        'b3_missed_mean': _mean([len(r['missed']) for r in rows]),
        'b3_missed_zero': sum(not r['missed'] for r in rows),
        'passed': sum(r['pass'] for r in rows),
        'cost_usd': round(sum(r.get('usage', {}).get('total_cost_usd') or 0 for r in rows), 2),
    }


def summarize(results):
    clean = [r for r in results if not r.get('escaped')]
    design = [r for r in clean if r['group'] == 'design']
    holdout = [r for r in clean if r['group'] == 'holdout']
    by_type = {}
    for t in TYPES:
        rows = [r for r in design if r['type'] == t]
        if rows:
            by_type[t] = {'passed': sum(r['pass'] for r in rows), 'runs': len(rows)}
    return {
        'design': _block(design),
        'holdout': _block(holdout),
        'b4_holdout_pass_rate': round(sum(r['pass'] for r in holdout) / len(holdout), 3) if holdout else None,
        'b5_by_type': by_type,
        'not_clean': sorted(f"{r['id']}#{r['run']}" for r in results if r.get('escaped')),
        'leaked': sorted(f"{r['id']}#{r['run']}" for r in results if r.get('leaks')),
        'cut_short': sorted(f"{r['id']}#{r['run']}" for r in results if r.get('usage', {}).get('said_limit')),
        'harness': sorted({r.get('harness_ref', '') for r in results}),
        'cases': [{k: r[k] for k in ('id', 'type', 'group', 'run', 'pass')} | {
            'gate': r['gate']['status'], 'placement': r['placement']['accuracy'],
            'created': r['placement']['created'], 'missed': len(r['missed']),
            'cost_usd': round(r.get('usage', {}).get('total_cost_usd') or 0, 2)} for r in sorted(
                clean, key=lambda r: (r['group'], TYPES.index(r['type']), r['id'], r['run']))],
    }


def _fmt(value):
    return '—' if value is None else str(value)


def markdown(summary, tag):
    d, h = summary['design'], summary['holdout']
    lines = [f'## Harness eval: `{tag}`', '', 'Harness: ' + ', '.join(f'`{h[:9]}`' for h in summary['harness']), '', '| Metric | Design | Holdout |', '| --- | --- | --- |']
    lines.append(f"| Runs | {d['runs']} | {h['runs']} |")
    lines.append(f"| B1 gate passes (no failure the untouched case lacks) | {d['b1_gate_pass']}/{d['runs']} | {h['b1_gate_pass']}/{h['runs']} |")
    lines.append(f"| B1 inconclusive (a step failed with no readable cause in run and control) | {d['b1_inconclusive']} | {h['b1_inconclusive']} |")
    lines.append(f"| B2 placement accuracy (mean) | {_fmt(d['b2_placement'])} | {_fmt(h['b2_placement'])} |")
    lines.append(f"| B3 missed edit points (mean) | {_fmt(d['b3_missed_mean'])} | {_fmt(h['b3_missed_mean'])} |")
    lines.append(f"| B3 runs with none missed | {d['b3_missed_zero']}/{d['runs']} | {h['b3_missed_zero']}/{h['runs']} |")
    lines.append(f"| Runs passed (B1, B2 = 1, B3 = 0) | {d['passed']}/{d['runs']} | {h['passed']}/{h['runs']} |")
    lines.append(f"| B4 holdout pass rate | | {_fmt(summary['b4_holdout_pass_rate'])} |")
    lines.append(f"| Usage (USD, API-priced) | {d['cost_usd']} | {h['cost_usd']} |")
    lines += ['', '| B5 task type | Passed / runs (design) |', '| --- | --- |']
    for t in TYPES:
        cell = summary['b5_by_type'].get(t)
        lines.append(f"| {t} | {cell['passed']}/{cell['runs']} |" if cell else f'| {t} | not run |')
    lines += ['', '| Case | Type | Group | Run | Gate | Placement | Created | Missed | Pass | USD |',
              '| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |']
    for c in summary['cases']:
        lines.append(f"| {c['id']} | {c['type']} | {c['group']} | {c['run']} | {c['gate']} | {_fmt(c['placement'])} "
                     f"| {c['created']} | {c['missed']} | {'yes' if c['pass'] else 'no'} | {_fmt(c['cost_usd'])} |")
    if summary['cut_short']:
        lines += ['', 'Ended on a usage-limit notice before the agent finished its own checks (scored as left): '
                  + ', '.join(summary['cut_short'])]
    if summary['leaked']:
        lines += ['', 'The laid-over harness names a file the answer created in: ' + ', '.join(summary['leaked'])]
    if summary['not_clean']:
        lines += ['', 'Left out (the agent read outside its case repository): ' + ', '.join(summary['not_clean'])]
    return '\n'.join(lines) + '\n'
