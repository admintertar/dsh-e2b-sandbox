/** Python supervisor run inside the sandbox for one bounded ordinary command. */
export const runnerScript = String.raw`
import base64, codecs, hashlib, json, os, selectors, signal, socket, stat, struct, subprocess, sys, time, uuid

MAX_OUT, MAX_ERR, MAX_INPUT, MAX_FRAME = 16384, 8192, 16384, 196608
ROOT = '/tmp/dsh-e2b-tasks'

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

def directory(path):
    value = os.lstat(path)
    if not stat.S_ISDIR(value.st_mode) or os.path.realpath(path) != path:
        raise RuntimeError('identity: task storage path is not a real directory')
    if path != '/tmp' and (value.st_uid != os.geteuid() or value.st_mode & 0o077):
        raise RuntimeError('identity: task directory owner or permissions changed')

def save(folder, value):
    directory(ROOT)
    directory(folder)
    temporary = folder + '/state.tmp'
    fd = os.open(temporary, os.O_CREAT | os.O_EXCL | os.O_WRONLY | os.O_NOFOLLOW, 0o600)
    try:
        with os.fdopen(fd, 'w', encoding='utf-8') as target:
            json.dump(value, target, separators=(',', ':'), ensure_ascii=False)
        os.replace(temporary, folder + '/state.json')
    finally:
        try:
            os.unlink(temporary)
        except FileNotFoundError:
            pass

def tcp_listeners():
    sockets = {}
    for name in ('tcp', 'tcp6'):
        try:
            source = open('/proc/net/' + name, encoding='ascii')
        except FileNotFoundError:
            if name == 'tcp6':
                continue
            raise
        with source:
            for row in list(source)[1:]:
                fields = row.split()
                if len(fields) > 9 and fields[3] == '0A':
                    sockets[fields[9]] = int(fields[1].rsplit(':', 1)[1], 16)
    return sockets

def task_ports(group):
    sockets, ports = tcp_listeners(), set()
    for name in os.listdir('/proc'):
        if not name.isdigit():
            continue
        process_path = '/proc/' + name
        try:
            if os.getpgid(int(name)) != group:
                continue
            with open(process_path + '/stat', encoding='utf-8') as source:
                row = source.read()
            if int(row[row.rfind(')') + 2:].split()[2]) != group:
                continue
            for fd in os.listdir(process_path + '/fd'):
                link = os.readlink(process_path + '/fd/' + fd)
                if link.startswith('socket:[') and link[8:-1] in sockets:
                    ports.add(sockets[link[8:-1]])
        except (FileNotFoundError, ProcessLookupError):
            continue
    return ports

def main():
    spec = json.loads(base64.urlsafe_b64decode(sys.argv[1] + '=' * (-len(sys.argv[1]) % 4)))
    if spec['version'] != 1 or spec['kind'] != 'command' or str(uuid.UUID(spec['taskId'])) != spec['taskId']:
        raise RuntimeError('identity: invalid task specification')
    if not 0 < len(spec['command']) <= 8192 or hashlib.sha256(spec['command'].encode()).hexdigest() != spec['commandDigest']:
        raise RuntimeError('identity: invalid task command digest')
    if type(spec['stdinEnabled']) is not bool or type(spec['taskTimeoutMs']) is not int or not 0 <= spec['taskTimeoutMs'] <= 2147483647:
        raise RuntimeError('identity: invalid task control settings')
    own_identity = identity(os.getpid())
    if not hasattr(socket, 'SO_PEERCRED'):
        raise RuntimeError('identity: sandbox lacks Linux socket peer credentials')
    directory('/tmp')
    try:
        os.mkdir(ROOT, 0o700)
    except FileExistsError:
        pass
    directory(ROOT)
    folder = ROOT + '/' + spec['taskId']
    os.mkdir(folder, 0o700)
    directory(folder)
    socket_path = folder + '/control.sock'
    server = socket.socket(socket.AF_UNIX, socket.SOCK_STREAM)
    child, selector = None, selectors.DefaultSelector()
    try:
        server.bind(socket_path)
        os.chmod(socket_path, 0o600)
        server.listen(8)
        server.setblocking(False)
        selector.register(server, selectors.EVENT_READ, 'server')
        cwd = os.path.realpath(spec.get('requestedCwd') or os.getcwd())
        os.chdir(cwd)
        child_env = {key: value for key, value in os.environ.items() if not key.startswith('DSH_E2B_TASK_')}
        child = subprocess.Popen(['/bin/bash', '-c', spec['command']], cwd=cwd, env=child_env,
                                 stdin=subprocess.PIPE if spec['stdinEnabled'] else subprocess.DEVNULL,
                                 stdout=subprocess.PIPE, stderr=subprocess.PIPE, start_new_session=True)
        state = {key: spec[key] for key in ('owner', 'sessionId', 'taskId', 'nonce', 'connection', 'sandboxId',
                                           'commandDigest', 'kind', 'stdinEnabled', 'taskTimeoutMs')}
        state.update({'cwd': cwd, 'identity': own_identity, 'startedAt': int(time.time() * 1000), 'status': 'running',
                      'ports': [], 'portsVerified': False})
        buffers, totals, decoders, peers, pending_input = {}, {}, {}, {}, bytearray()
        for name, stream in (('stdout', child.stdout), ('stderr', child.stderr)):
            os.set_blocking(stream.fileno(), False)
            selector.register(stream, selectors.EVENT_READ, name)
            buffers[name], totals[name] = bytearray(), 0
            decoders[name] = codecs.getincrementaldecoder('utf-8')('replace')
        if child.stdin is not None:
            os.set_blocking(child.stdin.fileno(), False)
        deadline = time.monotonic() + spec['taskTimeoutMs'] / 1000 if spec['taskTimeoutMs'] else None
        stop_reason, known_ports, ports_ok = None, set(), True
        ended, last_save = None, 0

        def publish():
            for name in ('stdout', 'stderr'):
                raw, total = bytes(buffers[name]), totals[name]
                state[name] = {'offset': total - len(raw), 'total': total, 'text': raw.decode('utf-8')}
            save(folder, state)

        def append_output(name, block, final=False):
            data = decoders[name].decode(block, final=final).encode('utf-8')
            totals[name] += len(data)
            buffers[name].extend(data)
            cap = MAX_OUT if name == 'stdout' else MAX_ERR
            del buffers[name][:-cap]
            while buffers[name] and buffers[name][0] & 0xc0 == 0x80:
                del buffers[name][0]

        def update_ports():
            nonlocal ports_ok
            try:
                current = task_ports(child.pid)
                known_ports.update(current)
                if len(current) <= 256:
                    state['ports'] = [{'port': port, 'state': 'listening'} for port in sorted(current)]
                    state['portsVerified'] = True
                    return
            except (OSError, ValueError, IndexError):
                pass
            ports_ok = False
            state['ports'], state['portsVerified'] = [], False

        def stop(reason):
            nonlocal stop_reason
            if stop_reason:
                return
            stop_reason, state['status'] = reason, 'stopping'
            update_ports()
            publish()
            # Until waitpid reaps this child its PID cannot identify a reused process group.
            if child.poll() is None:
                try:
                    os.killpg(child.pid, signal.SIGKILL)
                except ProcessLookupError:
                    pass

        def finish(status, code):
            nonlocal ports_ok
            state.update({'status': status, 'exitCode': code, 'endedAt': int(time.time() * 1000)})
            try:
                listening = set(tcp_listeners().values())
            except (OSError, ValueError, IndexError):
                ports_ok, listening = False, set()
            if len(known_ports) > 256:
                state['ports'], ports_ok = [], False
            else:
                state['ports'] = [{'port': port, 'state': ('listening' if port in listening else 'closed') if ports_ok else 'unverified'}
                                  for port in sorted(known_ports)]
            state['portsVerified'] = ports_ok
            publish()

        publish()
        # The SDK stream carries just this receipt. A slow start may outlive
        # the subscriber, in which case the durable file is still authoritative.
        try:
            os.write(1, json.dumps(state, separators=(',', ':')).encode() + b'\n')
        except BrokenPipeError:
            pass
        while True:
            now = time.monotonic()
            if deadline is not None and now >= deadline and child.poll() is None:
                stop('timed_out')
            if pending_input and child.stdin is not None:
                try:
                    written = os.write(child.stdin.fileno(), pending_input)
                    del pending_input[:written]
                except BlockingIOError:
                    pass
                except BrokenPipeError:
                    pending_input.clear()
                    child.stdin.close()
                    child.stdin = None
            for key, _ in selector.select(0.05):
                name, stream = key.data, key.fileobj
                if name in ('stdout', 'stderr'):
                    block = os.read(stream.fileno(), 4096)
                    append_output(name, block, final=not block)
                    if not block:
                        selector.unregister(stream)
                        stream.close()
                elif name == 'server':
                    try:
                        peer, _ = server.accept()
                    except BlockingIOError:
                        continue
                    if len(peers) >= 8:
                        peer.close()
                        continue
                    peer.setblocking(False)
                    peers[peer] = [bytearray(), now + 2]
                    selector.register(peer, selectors.EVENT_READ, 'peer')
                else:
                    peer = stream
                    raw = b''
                    try:
                        block = peer.recv(4096)
                        peers[peer][0].extend(block)
                        raw = peers[peer][0]
                        if not block or len(raw) > MAX_FRAME:
                            raise RuntimeError('identity: invalid task control frame')
                        if not raw.endswith(b'\n'):
                            continue
                        request = json.loads(raw)
                        _, peer_uid, _ = struct.unpack('3i', peer.getsockopt(socket.SOL_SOCKET, socket.SO_PEERCRED, 12))
                        if peer_uid != os.geteuid() or request.get('nonce') != spec['nonce'] or request.get('taskId') != spec['taskId']:
                            raise RuntimeError('identity: task control binding mismatch')
                        action = request.get('action')
                        if action == 'stdin':
                            data = request.get('data')
                            if not spec['stdinEnabled'] or child.stdin is None or not isinstance(data, str):
                                raise RuntimeError('identity: task stdin was not explicitly enabled or is closed')
                            data = data.encode('utf-8')
                            if len(data) > MAX_INPUT or len(pending_input) + len(data) > 4 * MAX_INPUT:
                                raise RuntimeError('task stdin input queue is full')
                            pending_input.extend(data)
                        elif action == 'kill':
                            if child.poll() is None:
                                stop('stopped')
                            else:
                                code = child.returncode
                                finish(stop_reason or ('completed' if code == 0 else 'failed'), code)
                        elif action != 'snapshot':
                            raise RuntimeError('identity: unsupported task control action')
                        elif state['status'] == 'running':
                            update_ports()
                        publish()
                        peer.settimeout(0.5)
                        peer.sendall(json.dumps(state, separators=(',', ':'), ensure_ascii=False).encode() + b'\n')
                    except Exception as error:
                        try:
                            peer.settimeout(0.1)
                            peer.sendall(json.dumps({'error': str(error)}, ensure_ascii=False).encode() + b'\n')
                        except OSError:
                            pass
                    finally:
                        if peer in peers and (not block or raw.endswith(b'\n') or len(raw) > MAX_FRAME):
                            selector.unregister(peer)
                            peers.pop(peer)
                            peer.close()
            for peer, (_, limit) in list(peers.items()):
                if now >= limit:
                    selector.unregister(peer)
                    peers.pop(peer)
                    peer.close()
            code = child.poll()
            if code is not None:
                ended = ended or time.monotonic()
                # Drain pipes briefly even if a detached descendant keeps its inherited fd open.
                active = any(key.data in ('stdout', 'stderr') for key in selector.get_map().values())
                if not active or time.monotonic() - ended > 0.5:
                    finish(stop_reason or ('completed' if code == 0 else 'failed'), code)
                    break
            if now - last_save >= 0.1:
                update_ports()
                publish()
                last_save = now
    finally:
        if child is not None and child.poll() is None:
            try:
                os.killpg(child.pid, signal.SIGKILL)
            except ProcessLookupError:
                pass
        for key in list(selector.get_map().values()):
            key.fileobj.close()
        selector.close()
        try:
            os.unlink(socket_path)
        except FileNotFoundError:
            pass

try:
    main()
except Exception as error:
    print(json.dumps({'error': 'identity: runner failed: ' + str(error)}, ensure_ascii=False), flush=True)
    raise SystemExit(2)
`
