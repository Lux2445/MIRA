import json
import os
import platform
import shutil
import subprocess
from pathlib import Path

report = {
    "cpu": platform.processor(),
    "logicalCores": os.cpu_count(),
    "os": platform.platform(),
    "diskFreeGiB": round(shutil.disk_usage(Path.cwd()).free / 2**30, 1),
}
try:
    result = subprocess.run(
        ["nvidia-smi", "--query-gpu=name,memory.total,driver_version", "--format=csv,noheader"],
        capture_output=True,
        text=True,
        timeout=15,
    )
    report["gpu"] = result.stdout.strip() or result.stderr.strip()
except Exception as e:
    report["gpuError"] = str(e)
try:
    import torch

    report["torch"] = torch.__version__
    report["cudaAvailable"] = torch.cuda.is_available()
    if torch.cuda.is_available():
        report["freeVRAMBytes"], report["totalVRAMBytes"] = torch.cuda.mem_get_info()
except ImportError:
    report["torch"] = "not installed"
if os.name == "nt":
    import ctypes

    class Memory(ctypes.Structure):
        _fields_ = [("length", ctypes.c_ulong), ("load", ctypes.c_ulong)] + [
            (name, ctypes.c_ulonglong)
            for name in [
                "total",
                "available",
                "pageTotal",
                "pageAvailable",
                "virtualTotal",
                "virtualAvailable",
                "extended",
            ]
        ]

    m = Memory()
    m.length = ctypes.sizeof(Memory)
    ctypes.windll.kernel32.GlobalMemoryStatusEx(ctypes.byref(m))
    report["ramGiB"] = round(m.total / 2**30, 1)
    report["ramAvailableGiB"] = round(m.available / 2**30, 1)
print(json.dumps(report, ensure_ascii=False, indent=2))
