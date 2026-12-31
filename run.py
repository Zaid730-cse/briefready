"""One-step start: sets up a private environment, starts the server, opens the browser."""
import os
import socket
import subprocess
import sys
import threading
import time
import webbrowser
from pathlib import Path

ROOT = Path(__file__).resolve().parent
PYTHON = ROOT / ".venv" / ("Scripts/python.exe" if os.name == "nt" else "bin/python")


def free_port():
    for port in range(8000, 8020):
        with socket.socket() as s:
            try:
                s.bind(("127.0.0.1", port))
                return port
            except OSError:
                continue
    sys.exit("Ports 8000 to 8019 are all busy. Close other servers and try again.")


def open_when_ready(port):
    for _ in range(100):
        try:
            socket.create_connection(("127.0.0.1", port), 1).close()
        except OSError:
            time.sleep(0.2)
            continue
        webbrowser.open(f"http://127.0.0.1:{port}")
        return


def main():
    if sys.version_info < (3, 10):
        sys.exit("Please install Python 3.10 or newer.")
    ready = PYTHON.exists() and subprocess.run(
        [PYTHON, "-c", "import fastapi, uvicorn, httpx"], capture_output=True).returncode == 0
    if not ready:
        print("First run: installing what BriefReady needs (internet required)...")
        subprocess.run([sys.executable, "-m", "venv", ROOT / ".venv"], check=True)
        subprocess.run([PYTHON, "-m", "pip", "install", "-q", "-r", ROOT / "requirements.txt"], check=True)
    port = free_port()
    print(f"\nBriefReady is at http://127.0.0.1:{port}  (Ctrl+C to stop)\n")
    threading.Thread(target=open_when_ready, args=(port,), daemon=True).start()
    try:
        subprocess.run([PYTHON, "-m", "uvicorn", "app:app", "--port", str(port)], cwd=ROOT)
    except KeyboardInterrupt:
        pass


if __name__ == "__main__":
    main()
