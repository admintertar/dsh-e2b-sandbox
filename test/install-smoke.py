"""Exercise the DSH CLI against three install sources with no plugin node_modules."""
import json
import os
import pathlib
import subprocess
import time

root = pathlib.Path(os.environ['RUNNER_TEMP'])
cli = root / 'runtime/node_modules/@deepseek-ai/dsh/lib/bin.js'
plugin = pathlib.Path.cwd()
name = 'dsh-e2b-sandbox'
version = json.loads((plugin / 'package.json').read_text(encoding='utf-8'))['version']
archive = root / 'package' / f'{name}-{version}.tgz'
repository = f"https://github.com/{os.environ['GITHUB_REPOSITORY']}#{os.environ['GITHUB_SHA']}"


def check_install(mode, source):
    print(f'Testing {mode} from {source}', flush=True)
    target = root / ('dsh-' + mode)
    target.mkdir()

    def dsh(*args):
        return dict(args=['node', str(cli), *args], cwd=target,
                    env=dict(os.environ, DSH_HOME=str(target)))

    subprocess.run(**dsh('plugin', '--profile', 'web', 'add', str(source)), check=True)
    profile = target / 'profiles/web'
    manifest = json.loads((profile / 'package.json').read_text(encoding='utf-8'))
    assert name in manifest['dsh']['profile']['bundles'], manifest
    installed = profile / 'node_modules' / name
    assert json.loads((installed / 'package.json').read_text(encoding='utf-8'))['version'] == version
    for entry in ['dist/index.js', 'dist/client.js']:
        assert (installed / entry).read_bytes().replace(b'\r\n', b'\n') == (plugin / entry).read_bytes().replace(b'\r\n', b'\n'), entry
    if mode == 'directory':
        assert installed.samefile(plugin)
        assert not (plugin / 'node_modules').exists()
    log = target / 'startup.log'
    with log.open('wb') as output:
        proc = subprocess.Popen(**dsh('web', '--no-open', '--host', '127.0.0.1', '--port', '0'),
                                stdout=output, stderr=subprocess.STDOUT)
        try:
            deadline = time.monotonic() + 60
            while True:
                text = log.read_text(encoding='utf-8', errors='replace')
                if proc.poll() is not None or time.monotonic() > deadline:
                    raise RuntimeError(text or 'DSH did not start')
                if 'did not activate' in text or 'failed to import' in text:
                    raise RuntimeError(text)
                if '127.0.0.1:' in text:
                    print(f'{mode} activated successfully', flush=True)
                    break
                time.sleep(0.25)
        finally:
            proc.terminate()
            proc.wait(timeout=10)


for mode, source in [('directory', plugin), ('tarball', archive), ('github', repository)]:
    print(f'::group::{mode}', flush=True)
    try:
        check_install(mode, source)
    finally:
        print('::endgroup::', flush=True)
