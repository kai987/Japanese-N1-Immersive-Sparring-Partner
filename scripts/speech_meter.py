"""Bounded two-second CPU observations, normalized to 100% for the whole machine."""
import json
import os
import threading
import time


class SessionMeter:
    def __init__(self):
        self.start = time.monotonic()
        self.samples = []
        self.done = threading.Event()
        self.worker = threading.Thread(target=self.poll, daemon=True)
        self.worker.start()

    def poll(self):
        try:
            import psutil
        except ImportError:
            return
        while not self.done.is_set():
            t = time.monotonic()
            try:
                cpu = psutil.cpu_times()
                engines = {}
                for proc in psutil.process_iter(['pid','name']):
                    if proc.info['name'] != 'run':
                        continue
                    try:
                        if not proc.exe().endswith('/AivisSpeech-Engine/run'):
                            continue
                        times = proc.cpu_times()
                        engines[(proc.pid,proc.create_time())] = times.user+times.system
                    except (psutil.NoSuchProcess, psutil.AccessDenied):
                        continue
                self.samples.append((t,sum(cpu),cpu.idle,engines))
            except (OSError,psutil.Error):
                pass
            self.done.wait(max(.1,2-(time.monotonic()-t)))

    def finish(self):
        self.done.set()
        self.worker.join(timeout=2)
        end = time.monotonic()
        cores = os.cpu_count() or 1
        spans = {'system':[], 'engine':[]}
        for a,b in zip(self.samples,self.samples[1:]):
            dt = b[0]-a[0]
            total = b[1]-a[1]
            if not 1 <= dt <= 3.5 or total <= 0:
                continue
            spans['system'].append((dt,100*(1-(b[2]-a[2])/total)))
            if a[3] and a[3].keys()==b[3].keys():
                spans['engine'].append((dt,100*(sum(b[3].values())-sum(a[3].values()))/(cores*dt)))
        elapsed = end-self.start
        data = {'elapsedSeconds':round(elapsed,3),'logicalCpus':cores,
                'observedEngines':max((len(x[3]) for x in self.samples),default=None)}
        for name,windows in spans.items():
            sampled = sum(t for t,_ in windows)
            data[name] = {'coveragePct':round(100*sampled/elapsed,2) if elapsed else None,
                'meanPct':round(sum(t*r for t,r in windows)/sampled,2) if sampled else None,
                'peakPct':round(max(r for _,r in windows),2) if sampled else None}
        print('AIVIS_TIMING_JSON='+json.dumps(data), flush=True)
