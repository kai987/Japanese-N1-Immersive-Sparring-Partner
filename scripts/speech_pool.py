"""Add isolated, bounded Aivis engines inside the recording session's existing OS lock."""
import contextlib
import fcntl
import hashlib
import json
import os
from pathlib import Path
import re
import signal
import socket
import subprocess
import sys
import time
import urllib.request

PRIMARY = "http://127.0.0.1:10101"
ENGINE = Path("/Applications/AivisSpeech.app/Contents/Resources/AivisSpeech-Engine/run")
SUPPORT = Path.home() / "Library/Application Support"
MODEL = SUPPORT / "AivisSpeech-Engine/Models/baaae3c0-7b22-4605-8ba5-80c959b41a48.aivmx"
MODEL_HASH = "352858a737b23fe0bd0b7bd73a4956be262aad9bb24a7bf0d1eae9a71a466469"
LOCK = SUPPORT / "AivisSpeech Automation/recording.lock"
VOICE = "396a746d-742f-4e43-b722-1182a7fab9af"


def choose(project, count, chars, longest):
    # Stay serial outside the measured batch envelope. Count only the requests
    # left after lookup, resume and grouping. Japanese word cards stay serial.
    if os.environ.get('AIVIS_SERIAL') == '1':
        return 1
    if project == 'it' and count >= 12 and chars >= 1000 and longest >= 120:
        return 3
    if project == 'n1' and count >= 50 and chars >= 1900 and longest >= 60:
        return 3
    return 1


def capacity(n):
    # Budget for model loading before opening additional local listeners.
    # Missing measurements must never block the existing single-engine path.
    try:
        import psutil
        return (psutil.virtual_memory().available >= (4 * (n-1) + 2) * 1024**3
                and psutil.cpu_percent(interval=.25) < 60)
    except (ImportError, OSError, RuntimeError):
        return False


def readable(fd):
    """Only an inherited open description with an exclusive lock may run auxiliaries."""
    if fd < 0 or not os.path.samestat(os.fstat(fd), LOCK.stat()):
        return False
    with LOCK.open('rb') as other:
        try:
            fcntl.flock(other, fcntl.LOCK_EX | fcntl.LOCK_NB)
        except BlockingIOError:
            try:
                fcntl.flock(fd, fcntl.LOCK_EX | fcntl.LOCK_NB)
                return True
            except BlockingIOError:
                return False
    return False


def available():
    if sys.platform != 'darwin' or (os.cpu_count() or 1) < 10:
        return False
    level = int(subprocess.check_output(['sysctl','-n','kern.memorystatus_vm_pressure_level'],timeout=4))
    limits = re.findall(r'CPU_Speed_Limit\s*=\s*(\d+)',subprocess.check_output(['pmset','-g','therm'],text=True,timeout=4))
    return level == 1 and all(int(x) >= 90 for x in limits)


def get(base, name):
    with urllib.request.build_opener(urllib.request.ProxyHandler({})).open(base+'/'+name,timeout=15) as stream:
        if stream.url != base+'/'+name:
            raise RuntimeError('Unexpected engine redirect')
        return json.load(stream)


def verified(base):
    return get(base,'version') == '1.3.1' and any(
        s['name']=='morioki' and s['speaker_uuid']==VOICE and s['version']=='1.0.0'
        and any(v['name']=='ノーマル' and v['id']==497929760 for v in s['styles'])
        for s in get(base,'speakers'))


def start(fd, threads, children):
    with socket.socket() as sock:
        sock.bind(('127.0.0.1',0))
        port=sock.getsockname()[1]
    base='http://127.0.0.1:'+str(port)
    proc=subprocess.Popen([ENGINE,'--host','127.0.0.1','--port',str(port),'--cpu_num_threads',str(threads),
                           '--disable_mutable_api','--disable_sentry'],pass_fds=(fd,),
                          stdin=subprocess.DEVNULL,stdout=subprocess.DEVNULL,stderr=subprocess.DEVNULL)
    children.append(proc)
    deadline=time.monotonic()+35
    while proc.poll() is None and time.monotonic()<deadline:
        try:
            get(base,'version')
        except OSError:
            time.sleep(.2)
            continue
        owners=subprocess.check_output(['/usr/sbin/lsof','-nP','-t','-iTCP:'+str(port),'-sTCP:LISTEN'],text=True,timeout=4)
        if owners.split()!=[str(proc.pid)] or not verified(base):
            raise RuntimeError('Unexpected local Aivis engine')
        return base
    raise RuntimeError('Private engine not ready')


def stop(children):
    for proc in children:
        if proc.poll() is None:
            with contextlib.suppress(ProcessLookupError):
                proc.send_signal(signal.SIGINT)
    for proc in children:
        proc.wait(timeout=60)


@contextlib.contextmanager
def engines(project, count, chars, longest, fd):
    children=[]
    urls=[PRIMARY]
    reason='serial'
    started=time.monotonic()
    n=choose(project,count,chars,longest)
    try:
        if n>1:
            try:
                if not readable(fd):
                    reason='lock'
                elif not available() or not capacity(n):
                    reason='resource_limits'
                elif not ENGINE.is_file() or not verified(PRIMARY):
                    reason='engine'
                elif hashlib.sha256(MODEL.read_bytes()).hexdigest()!=MODEL_HASH:
                    reason='model_changed'
                else:
                    # Aivis compiles its user dictionary during startup. Concurrent
                    # initializers can remove each other's temporary dictionary.
                    private = []
                    for i in range(n-1):
                        if not available():
                            raise RuntimeError("Resource pressure during startup")
                        private.append(start(fd, 2 if i < 2 else 1, children))
                    if not available():
                        reason='pressure'
                    else:
                        urls+=private
                        reason='parallel'
            except (OSError,RuntimeError,ValueError,KeyError,subprocess.SubprocessError) as error:
                reason=type(error).__name__
                print('Aivis pool unavailable:',reason,str(error)[:120],file=sys.stderr,flush=True)
            if len(urls)==1:
                stop(children)
        yield urls
    finally:
        stop(children)
        record=dict(project=project,count=count,chars=chars,engines=len(urls),reason=reason,
                    poolSeconds=round(time.monotonic()-started,3),auxExit=[c.returncode for c in children])
        print('AIVIS_POOL_JSON='+json.dumps(record),file=sys.stderr,flush=True)


if __name__=='__main__':
    with engines('it', *(int(x) for x in sys.argv[1:4]),3) as urls:
        print(json.dumps(urls),flush=True)
        sys.stdin.buffer.read(1)
