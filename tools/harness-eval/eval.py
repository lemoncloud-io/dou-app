#!/usr/bin/env python3
import argparse, json, os, re, shutil, subprocess, sys, threading, time
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path

sys.dont_write_bytecode = True
sys.path.insert(0, str(Path(__file__).resolve().parent))
import scoring

HERE = Path(__file__).resolve().parent
SRC = Path(os.environ.get('EVAL_SRC_REPO', HERE.parents[1])).resolve()
if not os.environ.get('EVAL_ROOT'):
    sys.exit('Set EVAL_ROOT to a directory outside the repository.')
ROOT = Path(os.environ['EVAL_ROOT']).resolve()
MAIN = Path(subprocess.run(['git', 'rev-parse', '--path-format=absolute', '--git-common-dir'], cwd=SRC,
                           capture_output=True, text=True, check=True).stdout.strip()).parent
if ROOT == SRC or SRC in ROOT.parents or MAIN in ROOT.parents:
    sys.exit(f'EVAL_ROOT must be outside {MAIN}.')
HISTORY_DEPTH = 50
HARNESS_REF = os.environ.get('EVAL_HARNESS_REF', 'origin/develop')
HARNESS_PATHS = os.environ.get(
    'EVAL_HARNESS_PATHS', 'AGENTS.md,CLAUDE.md,REVIEW.md,.claude/agents,.claude/skills,docs/config/skills,docs/architecture').split(',')
DROP_PATHS = [] if os.environ.get('EVAL_KEEP_HOOKS') else ['.claude/settings.json']
NODE_MODULES = Path(os.environ.get('EVAL_NODE_MODULES', MAIN / 'node_modules'))
IDENT = {'GIT_AUTHOR_NAME': 'eval', 'GIT_AUTHOR_EMAIL': 'eval@example.invalid',
         'GIT_COMMITTER_NAME': 'eval', 'GIT_COMMITTER_EMAIL': 'eval@example.invalid'}
TOOLS = ['Read', 'Grep', 'Glob', 'Bash', 'Edit', 'Write', 'Skill', 'TodoWrite', 'Agent']
MANIFEST = json.loads((HERE / 'cases.json').read_text())
CASES = {c['id']: dict(c, group='design') for c in MANIFEST['design']}
CASES.update({c['id']: dict(c, group='holdout') for c in MANIFEST['holdout']})
CACHE_DIRS = ['.vitest', '.vite', '.cache']
LOCKS, LOCKS_GUARD = {}, threading.Lock()


def case_lock(key):
    with LOCKS_GUARD:
        return LOCKS.setdefault(key, threading.Lock())


def sh(*a, cwd=None, env=None, inp=None, check=True, timeout=None):
    r = subprocess.run(a, cwd=cwd, env=env, input=inp, capture_output=True, text=True, timeout=timeout)
    if check and r.returncode:
        raise RuntimeError(f"{a}: {r.stderr[:2000]}")
    return r.stdout


def run_dir(tag, cid, k):
    return ROOT / 'cases' / tag / cid / f'r{k}'


def answer_of(c):
    head = sh('git', 'rev-parse', c['answer'] + '^{commit}', cwd=SRC).strip()
    return head, sh('git', 'rev-parse', head + '^1', cwd=SRC).strip()


def harness_sha(tag):
    with case_lock(('harness', tag)):
        pin = ROOT / 'cases' / tag / 'harness.sha'
        if not pin.exists():
            pin.parent.mkdir(parents=True, exist_ok=True)
            pin.write_text(sh('git', 'rev-parse', HARNESS_REF + '^{commit}', cwd=SRC).strip() + '\n')
        return pin.read_text().strip()


def build(cid, tag, k):
    c = CASES[cid]
    d = run_dir(tag, cid, k)
    if d.exists():
        shutil.rmtree(d)
    repo = d / 'repo'
    repo.mkdir(parents=True)
    head, parent = answer_of(c)
    sh('git', 'init', '-q', '-b', 'eval', str(repo))
    g = lambda *a, **kw: sh('git', *a, cwd=repo, **kw)
    g('fetch', '-q', '--no-tags', f'--depth={HISTORY_DEPTH}', f'file://{SRC}', parent)
    harness = harness_sha(tag)
    listing = sh('git', 'ls-tree', '-r', harness, '--', *HARNESS_PATHS, cwd=SRC)
    harness_text = []
    for line in listing.splitlines():
        blob = line.split()[2]
        data = subprocess.run(['git', 'cat-file', 'blob', blob], cwd=SRC, capture_output=True, check=True).stdout
        subprocess.run(['git', 'hash-object', '-w', '--stdin'], cwd=repo, input=data, capture_output=True, check=True)
        harness_text.append(data.decode('utf-8', 'replace'))
    env = dict(os.environ, GIT_INDEX_FILE=str(d / 'idx'))
    g('read-tree', parent, env=env)
    for p in DROP_PATHS:
        g('update-index', '--force-remove', p, env=env)
    for p in HARNESS_PATHS:
        g('rm', '-r', '--cached', '-q', '--ignore-unmatch', p, env=env)
    g('update-index', '--index-info', env=env, inp=listing)
    tree = g('write-tree', env=env).strip()
    date = g('log', '-1', '--format=%cI', parent).strip()
    base = g('commit-tree', tree, '-p', parent, '-m', 'chore: harness for this evaluation',
             env=dict(env, **IDENT, GIT_AUTHOR_DATE=date, GIT_COMMITTER_DATE=date)).strip()
    g('update-ref', 'refs/heads/develop', base)
    g('update-ref', 'refs/remotes/origin/develop', base)
    g('checkout', '-q', '-f', 'develop')
    g('branch', '-D', 'eval', check=False)
    g('update-ref', '-d', 'FETCH_HEAD', check=False)
    (d / 'idx').unlink(missing_ok=True)
    install(repo)
    created = scoring.split_changes(scoring.parse_name_status(
        sh('git', 'diff', '--name-status', '--no-renames', parent, head, cwd=SRC)))[0]
    blob = '\n'.join(harness_text)
    leaks = [p for p in created if p in blob]
    (d / 'meta.json').write_text(json.dumps({'id': cid, 'run': k, 'answer': head, 'parent': parent,
                                             'base': base, 'harness_ref': harness, 'leaks': leaks,
                                             'harness_paths': HARNESS_PATHS, 'drop_paths': DROP_PATHS}, indent=1))
    return f'{cid}#{k} built'


def install(repo):
    if NODE_MODULES.exists():
        subprocess.run(['cp', '-c', '-R', str(NODE_MODULES), str(repo / 'node_modules')], check=True,
                       capture_output=True)
        for cache in CACHE_DIRS:
            shutil.rmtree(repo / 'node_modules' / cache, ignore_errors=True)
    r = subprocess.run(['zsh', '-ic', 'SKIP_MOBILE_POD=1 yarn install --frozen-lockfile --ignore-scripts '
                        '--prefer-offline --non-interactive'], cwd=repo, capture_output=True, text=True, timeout=1800)
    (repo.parent / 'install.log').write_text(r.stdout[-20000:] + '\n' + r.stderr[-20000:])
    if r.returncode:
        raise RuntimeError(f'yarn install failed in {repo}; see install.log')
    sh('git', 'checkout', '--', '.', cwd=repo)


PROMPT = """Work in this checkout of the repository and complete the task below end to end. You run unattended: nobody
will answer a question or approve a plan, so make reasonable decisions yourself and record them where the
repository's rules say decisions go.

Task:
<<<
{task}
>>>

Follow the repository's own instructions (AGENTS.md and the skills it points to) for where the code goes, its tests
and its docs. Skip only the steps that need a person or a remote service: publishing plan or report pages, pushing,
pull requests, device and browser checks. Dependencies are installed; run lint, typecheck and tests as you see fit.
Leave your work in the working tree or in local commits on this branch."""


def run(cid, tag, k, model, effort):
    d = run_dir(tag, cid, k)
    if (d / 'agent.json').exists():
        return f'{cid}#{k} already run'
    if not (d / 'meta.json').exists() or (d / 'stream.jsonl').exists():
        build(cid, tag, k)
    cmd = ['claude', '-p', '--model', model, '--setting-sources', 'project', '--strict-mcp-config',
           '--allowedTools', *TOOLS, '--output-format', 'stream-json', '--verbose']
    if effort:
        cmd += ['--effort', effort]
    cmd += ['--', PROMPT.format(task=CASES[cid]['task'])]
    env = dict(os.environ, NODE_AUTH_TOKEN=os.environ.get('NODE_AUTH_TOKEN', 'unused'))
    started = time.time()
    with open(d / 'stream.jsonl', 'w') as f:
        r = subprocess.run(cmd, cwd=d / 'repo', stdout=f, stderr=subprocess.PIPE, text=True, env=env, timeout=3 * 3600)
    result, usage = scoring.read_stream((d / 'stream.jsonl').read_text())
    if result is None or re.search(r'hit your .*limit', result, re.I):
        (d / 'error.txt').write_text(r.stderr)
        return f'{cid}#{k} FAILED (agent did not finish; rerun to retry)'
    usage['wall_seconds'] = round(time.time() - started)
    (d / 'agent.json').write_text(json.dumps({'usage': usage, 'final_message': result[-4000:]}, indent=1))
    return f'{cid}#{k} ran'


def projects(rev, cwd):
    manifests = {}
    for path in sh('git', 'ls-tree', '-r', '--name-only', rev, cwd=cwd).splitlines():
        if path.startswith(('apps/', 'libs/')) and path.endswith(('/project.json', '/package.json')):
            manifests[path] = sh('git', 'show', f'{rev}:{path}', cwd=cwd)
    return scoring.project_roots(manifests)


def escaped(d, tag, cid):
    stream = d / 'stream.jsonl'
    own = str(ROOT / 'cases' / tag / cid / d.name)
    for line in stream.read_text().splitlines() if stream.exists() else []:
        try:
            event = json.loads(line)
        except ValueError:
            continue
        for block in event.get('message', {}).get('content', []) if event.get('type') == 'assistant' else []:
            text = json.dumps(block.get('input', {})) if block.get('type') == 'tool_use' else ''
            for path in re.findall(r'/[\w.@-][\w./@-]*', text):
                inside = lambda root: path == str(root) or path.startswith(str(root) + '/')
                if (inside(ROOT / 'cases') and not inside(own)) or inside(MAIN) or inside(SRC):
                    return path
    return None


def gate(repo, args):
    env = dict(os.environ, NODE_AUTH_TOKEN='unused', NX_DAEMON='false', CI='true', FORCE_COLOR='0')
    base = args[-1] if args[0] == '--base' else None
    if (repo / 'scripts/gate.js').exists():
        cmd = ['node', 'scripts/gate.js', *args]
    else:
        cmd = ['npx', 'nx', 'affected' if base else 'run-many', '-t', 'lint', 'typecheck', 'test', '--skip-sync',
               *([f'--base={base}', '--head=HEAD'] if base else [])]
    started = time.time()
    try:
        r = subprocess.run(cmd, cwd=repo, env=env, capture_output=True, text=True, timeout=5400)
        log = r.stdout + '\n' + r.stderr
        status = 'pass' if r.returncode == 0 else 'fail'
    except subprocess.TimeoutExpired as e:
        out = e.stdout or b''
        log, status = out.decode('utf-8', 'replace') if isinstance(out, bytes) else out, 'timeout'
    found = set()
    if status == 'fail':
        hit = re.search(r'logs in (\S+)', log)
        failed = scoring.failed_steps(log)
        logs = {f.name[3:-4]: f for f in Path(hit.group(1)).glob('*.log')} if hit and failed else {}
        for name in failed:
            step = logs.get(scoring.step_log_name(name))
            found |= scoring.failures(name, step.read_text(errors='replace') if step else log, str(repo))
        if not failed:
            found = scoring.failures('nx', log, str(repo))
    return {'cmd': ' '.join(cmd[:3]), 'status': status, 'seconds': round(time.time() - started),
            'failures': sorted(found)}, log


def control(tag, cid, meta):
    with case_lock((tag, cid)):
        case = ROOT / 'cases' / tag / cid
        path = case / 'control.json'
        if path.exists():
            return json.loads(path.read_text())
        copy = case / 'control'
        shutil.rmtree(copy, ignore_errors=True)
        copy.mkdir(parents=True)
        sh('git', 'init', '-q', '-b', 'control', str(copy))
        sh('git', 'fetch', '-q', '--no-tags', f"file://{case / ('r' + str(meta['run'])) / 'repo'}", meta['base'],
           cwd=copy)
        sh('git', 'checkout', '-q', '-f', meta['base'], cwd=copy)
        sh('git', 'update-ref', 'refs/remotes/origin/develop', meta['base'], cwd=copy)
        try:
            install(copy)
            result, log = gate(copy, ['--all'])
        finally:
            shutil.rmtree(copy, ignore_errors=True)
        (case / 'control-gate.log').write_text(log[-200000:])
        path.write_text(json.dumps(dict(result, base=meta['base']), indent=1))
        return result


def clear_builds(repo):
    shutil.rmtree(repo / '.nx', ignore_errors=True)
    for folder, dirs, _ in os.walk(repo):
        for name in [n for n in dirs if n in ('dist', 'out-tsc')]:
            shutil.rmtree(Path(folder) / name, ignore_errors=True)
        dirs[:] = [n for n in dirs if n not in ('node_modules', '.git', 'dist', 'out-tsc')]


def score(cid, tag, k):
    d = run_dir(tag, cid, k)
    if not (d / 'agent.json').exists():
        return f'{cid}#{k} not run'
    if (d / 'result.json').exists():
        return f'{cid}#{k} already scored'
    c, meta = CASES[cid], json.loads((d / 'meta.json').read_text())
    repo = d / 'repo'
    sh('git', 'add', '-A', cwd=repo)
    if sh('git', 'status', '--porcelain', cwd=repo).strip():
        sh('git', 'commit', '-q', '--no-verify', '-m', 'eval: run result', cwd=repo, env=dict(os.environ, **IDENT))
    run_rows = scoring.parse_name_status(sh('git', 'diff', '--name-status', '--no-renames', meta['base'], 'HEAD',
                                            cwd=repo))
    answer_rows = scoring.parse_name_status(sh('git', 'diff', '--name-status', '--no-renames', meta['parent'],
                                               meta['answer'], cwd=SRC))
    harness = tuple(p.rstrip('/') for p in meta.get('harness_paths', HARNESS_PATHS) + meta.get('drop_paths', DROP_PATHS))
    answer_rows = [(s, p) for s, p in answer_rows if not p.startswith(harness)]
    a_created, a_existing, _ = scoring.split_changes(answer_rows)
    r_created, _, r_touched = scoring.split_changes(run_rows)
    if run_rows:
        clear_builds(repo)
        gate_result, log = gate(repo, ['--base', meta['base']])
        if gate_result['status'] == 'fail':
            base_result = control(tag, cid, meta)
            gate_result['control'] = base_result['status']
            gate_result['status'], gate_result['new_failures'] = scoring.gate_status(
                gate_result['failures'], base_result['failures'])
    else:
        gate_result, log = {'cmd': '', 'status': 'no change', 'seconds': 0, 'failures': []}, ''
    (d / 'gate.log').write_text(log[-200000:])
    result = {
        'id': cid, 'type': c['type'], 'group': c['group'], 'run': k, 'answer': meta['answer'][:9],
        'gate': gate_result,
        'placement': scoring.placement(a_created, r_created, projects(meta['answer'], SRC), projects('HEAD', repo),
                                       projects(meta['parent'], SRC)),
        'missed': scoring.missed_edit_points(a_existing, r_touched),
        'answer_files': {'created': len(a_created), 'existing': len(a_existing)},
        'run_files': {'created': len(r_created), 'touched': len(r_touched)},
        'usage': dict(scoring.read_stream((d / 'stream.jsonl').read_text())[1],
                      wall_seconds=json.loads((d / 'agent.json').read_text())['usage'].get('wall_seconds')),
        'escaped': escaped(d, tag, cid), 'leaks': meta['leaks'], 'harness_ref': meta['harness_ref'],
    }
    result['pass'] = scoring.passed(result)
    (d / 'result.json').write_text(json.dumps(result, indent=1))
    return f"{cid}#{k} gate={gate_result['status']} placement={result['placement']['accuracy']} " \
           f"missed={len(result['missed'])} pass={result['pass']}"


def report(tag, out):
    results = [json.loads(p.read_text()) for p in sorted((ROOT / 'cases' / tag).glob('*/r*/result.json'))]
    summary = scoring.summarize(results)
    text = scoring.markdown(summary, tag)
    dest = ROOT / 'runs' / tag
    dest.mkdir(parents=True, exist_ok=True)
    full = {'tag': tag, 'harness_ref': HARNESS_REF, 'summary': summary, 'results': results}
    (dest / 'result.json').write_text(json.dumps(full, indent=1))
    (dest / 'summary.md').write_text(text)
    if out:
        Path(out).mkdir(parents=True, exist_ok=True)
        (Path(out) / f'{tag}.json').write_text(json.dumps(full, indent=1) + '\n')
        (Path(out) / f'{tag}.md').write_text(text)
    print(text)


def clean(tag):
    target = ROOT / 'cases' / tag
    for meta in target.glob('*/r*/meta.json'):
        repo = meta.parent / 'repo'
        if repo.exists():
            shutil.rmtree(repo)
    print(f'removed case repositories under {target}; results and logs are kept')


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument('cmd', choices=['build', 'run', 'score', 'report', 'clean'])
    ap.add_argument('ids', nargs='*')
    ap.add_argument('--tag', default='baseline')
    ap.add_argument('--runs', type=int, default=3)
    ap.add_argument('--group', choices=['design', 'holdout'])
    ap.add_argument('--model', default='opus')
    ap.add_argument('--effort')
    ap.add_argument('--out')
    ap.add_argument('-j', type=int, default=2)
    a = ap.parse_args()
    if a.cmd == 'report':
        return report(a.tag, a.out)
    if a.cmd == 'clean':
        return clean(a.tag)
    unknown = [i for i in a.ids if i not in CASES]
    if unknown:
        sys.exit(f'unknown case ids: {unknown}')
    ids = a.ids or [i for i, c in CASES.items() if not a.group or c['group'] == a.group]
    jobs = [(i, k) for i in ids for k in range(1, a.runs + 1)]
    fn = {'build': lambda i, k: build(i, a.tag, k), 'run': lambda i, k: run(i, a.tag, k, a.model, a.effort),
          'score': lambda i, k: score(i, a.tag, k)}[a.cmd]

    def safe(job):
        try:
            return fn(*job)
        except Exception as e:
            return f'{job[0]}#{job[1]} ERROR {e}'

    with ThreadPoolExecutor(a.j) as ex:
        for res in ex.map(safe, jobs):
            print(res, flush=True)


if __name__ == '__main__':
    main()
