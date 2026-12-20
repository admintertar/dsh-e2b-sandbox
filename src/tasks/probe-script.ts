/** Short-lived verified reader and socket client for one remote task runner. */
export const probeScript = String.raw`
import base64, hashlib, json, os, socket, stat, struct, sys, time, uuid

ROOT, MAX_FRAME = '/tmp/dsh-e2b-tasks', 196608
MARKERS = {'owner': 'DSH_E2B_TASK_OWNER', 'sessionId': 'DSH_E2B_TASK_SESSION', 'taskId': 'DSH_E2B_TASK_ID',
           'nonce': 'DSH_E2B_TASK_NONCE', 'connection': 'DSH_E2B_TASK_CONNECTION',
           'sandboxId': 'DSH_E2B_TASK_SANDBOX', 'commandDigest': 'DSH_E2B_TASK_COMMAND'}

def identity(pid):
    root = '/proc/' + str(pid)
    with open('/proc/sys/kernel/random/boot_id', encoding='ascii') as source:
        boot = source.read().strip()
    with open(root + '/stat', encoding='utf-8') as source:
        row = source.read()
    with open(root + '/status', encoding='ascii') as source:
        uid = int(next(line for line in source if line.startswith('Uid:')).split()[1])
    with open(root + '/cmdline', 'rb') as source:
        digest = hashlib.sha256(source.read()).hexdigest()
    return {'pid': pid, 'bootId': boot, 'startTicks': row[row.rfind(')') + 2:].split()[19],
            'uid': uid, 'executable': os.path.realpath(root + '/exe'), 'cmdlineDigest': digest}

def read_state(task_id):
    root_fd = os.open(ROOT, os.O_RDONLY | os.O_DIRECTORY | os.O_NOFOLLOW)
    task_fd = None
    try:
        root_info = os.fstat(root_fd)
        if root_info.st_uid != os.geteuid() or root_info.st_mode & 0o077:
            raise RuntimeError('identity: task storage owner or permissions changed')
        task_fd = os.open(task_id, os.O_RDONLY | os.O_DIRECTORY | os.O_NOFOLLOW, dir_fd=root_fd)
        info = os.fstat(task_fd)
        if info.st_uid != os.geteuid() or info.st_mode & 0o077:
            raise RuntimeError('identity: task directory owner or permissions changed')
        fd = os.open('state.json', os.O_RDONLY | os.O_NOFOLLOW, dir_fd=task_fd)
        with os.fdopen(fd, 'r', encoding='utf-8') as source:
            info = os.fstat(source.fileno())
            if not stat.S_ISREG(info.st_mode) or info.st_uid != os.geteuid() or info.st_size > MAX_FRAME:
                raise RuntimeError('identity: invalid or oversized task result file')
            value = json.load(source)
        return task_fd, value
    except Exception:
        if task_fd is not None:
            os.close(task_fd)
        raise
    finally:
        os.close(root_fd)

def check_binding(state, request):
    spec = request['spec']
    if not isinstance(state, dict):
        raise RuntimeError('identity: task result has no confirmed identity')
    for key in ('owner', 'sessionId', 'taskId', 'nonce', 'connection', 'sandboxId', 'commandDigest',
                'kind', 'stdinEnabled', 'taskTimeoutMs'):
        if state.get(key) != spec.get(key):
            raise RuntimeError('identity: runner task binding mismatch for ' + key)
    if state.get('kind') != 'command' or not isinstance(state.get('identity'), dict):
        raise RuntimeError('identity: runner is not a registered ordinary command')
    if request.get('identity') is not None and state['identity'] != request['identity']:
        raise RuntimeError('identity: runner process identity changed')
    if request.get('pid') is not None and state['identity'].get('pid') != request['pid']:
        raise RuntimeError('identity: runner PID differs from its SDK binding')
    if request.get('cwd') is not None and state.get('cwd') != request['cwd']:
        raise RuntimeError('identity: runner working directory binding changed')
    if spec.get('requestedCwd') is not None and state.get('cwd') != spec['requestedCwd']:
        raise RuntimeError('identity: runner working directory differs from the request')
    if request.get('startedAt') is not None and state.get('startedAt') != request['startedAt']:
        raise RuntimeError('identity: runner start timestamp changed')
    if state.get('status') not in ('running', 'stopping', 'completed', 'failed', 'timed_out', 'stopped'):
        raise RuntimeError('identity: runner state is invalid')
    if state['status'] not in ('running', 'stopping'):
        if type(state.get('endedAt')) is not int or type(state.get('exitCode')) is not int:
            raise RuntimeError('identity: runner terminal result is unavailable')
        return True
    return False

def main():
    request = json.loads(base64.urlsafe_b64decode(sys.argv[1] + '=' * (-len(sys.argv[1]) % 4)))
    spec, action = request['spec'], request['action']
    if action not in ('snapshot', 'stdin', 'kill') or str(uuid.UUID(spec['taskId'])) != spec['taskId']:
        raise RuntimeError('identity: invalid task control operation or UUID')
    task_fd, state = None, None
    limit = time.monotonic() + 0.3
    while True:
        try:
            task_fd, state = read_state(spec['taskId'])
            break
        except FileNotFoundError:
            if time.monotonic() >= limit:
                if request.get('starting'):
                    raise RuntimeError('Runner has not published its first snapshot yet')
                raise RuntimeError('identity: task result is unavailable')
            time.sleep(0.03)
    try:
        if check_binding(state, request):
            print(json.dumps(state, separators=(',', ':'), ensure_ascii=False), flush=True)
            return
        if not request.get('allowLive'):
            # A delayed SDK listing grants no access. A later read can retry the binding.
            raise RuntimeError('Live task has no matching SDK process yet')
        if identity(state['identity']['pid']) != state['identity']:
            raise RuntimeError('identity: runner PID was reused or process identity changed')
        if state['identity']['uid'] != os.geteuid() or state['identity']['executable'] != os.path.realpath(sys.executable):
            raise RuntimeError('identity: runner UID or executable changed')
        cwd = os.readlink('/proc/' + str(state['identity']['pid']) + '/cwd')
        if cwd != state['cwd']:
            raise RuntimeError('identity: live runner cwd changed')
        with open('/proc/' + str(state['identity']['pid']) + '/environ', 'rb') as source:
            envs = dict(entry.split(b'=', 1) for entry in source.read().split(b'\0') if b'=' in entry)
        for field, marker in MARKERS.items():
            if envs.get(marker.encode()) != spec[field].encode():
                raise RuntimeError('identity: live process environment binding mismatch')
        if action == 'stdin' and (not state['stdinEnabled'] or not isinstance(request.get('data'), str)
                                  or len(request['data'].encode('utf-8')) > 16384):
            raise RuntimeError('identity: task stdin is disabled or input exceeds 16 KiB')
        client = socket.socket(socket.AF_UNIX, socket.SOCK_STREAM)
        client.settimeout(3)
        try:
            client.connect('/proc/self/fd/' + str(task_fd) + '/control.sock')
            pid, uid, _ = struct.unpack('3i', client.getsockopt(socket.SOL_SOCKET, socket.SO_PEERCRED, 12))
            if pid != state['identity']['pid'] or uid != state['identity']['uid'] or identity(pid) != state['identity']:
                raise RuntimeError('identity: task control socket peer identity changed')
            message = {'action': action, 'taskId': spec['taskId'], 'nonce': spec['nonce']}
            if action == 'stdin':
                message['data'] = request['data']
            client.sendall(json.dumps(message, separators=(',', ':'), ensure_ascii=False).encode() + b'\n')
            response = bytearray()
            while len(response) <= MAX_FRAME:
                block = client.recv(min(8192, MAX_FRAME + 1 - len(response)))
                if not block:
                    break
                response.extend(block)
                if response.endswith(b'\n'):
                    break
            if len(response) > MAX_FRAME or not response.endswith(b'\n'):
                raise RuntimeError('identity: runner response exceeds its bounded frame or is incomplete')
            value = json.loads(response)
            if isinstance(value, dict) and 'error' in value:
                raise RuntimeError(value['error'])
            check_binding(value, request)
            if action == 'kill' and value.get('status') in ('running', 'stopping'):
                until = time.monotonic() + 2
                while time.monotonic() < until:
                    newer_fd, newer = read_state(spec['taskId'])
                    os.close(newer_fd)
                    if check_binding(newer, request):
                        value = newer
                        break
                    time.sleep(0.03)
            print(json.dumps(value, separators=(',', ':'), ensure_ascii=False), flush=True)
        finally:
            client.close()
    except (FileNotFoundError, ProcessLookupError, ConnectionRefusedError, ConnectionResetError, BrokenPipeError):
        # An exit may replace the live snapshot and remove the socket between
        # read_state and connect. Re-read the result once, never replay input.
        newer_fd, newer = read_state(spec['taskId'])
        os.close(newer_fd)
        if not check_binding(newer, request) or newer['identity'] != state['identity']:
            raise
        print(json.dumps(newer, separators=(',', ':'), ensure_ascii=False), flush=True)
    finally:
        os.close(task_fd)

try:
    main()
except Exception as error:
    text = str(error)
    if isinstance(error, (FileNotFoundError, ProcessLookupError, AttributeError)):
        text = 'identity: task identity or required Linux capability is unavailable: ' + text
    print(json.dumps({'error': text}, ensure_ascii=False), flush=True)
    raise SystemExit(2)
`
