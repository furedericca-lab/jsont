"""Manage a verified current and previous JSONT release on Ferron-HA Seoul."""
import argparse
import json
import os
from pathlib import Path
import re
import shutil
import subprocess
import time
import uuid

from static_publish import ASSET, ENTRIES, FERRON, MAX_SIZE, checked, digest, file_hash, require, bundle, write_json

BASE = Path("C:/ProgramData/FerronHA")
NODE = BASE / "seoul"
STORAGE = BASE / "jsont-publications"
ACTIVE = STORAGE / "ferron-active.json"
LOCK = STORAGE / "ferron-switch.lock"
CONFIGS = (NODE / "seoul.conf", NODE / "mesh.conf")
SERVICES = ("Ferron", "FerronHASeoulMesh")
HOST = "jsont.mofahub.com"
LISTENERS = ("[fd00:4b9:d6f8::4]:443", "192.168.192.10:11443")
ROOT_LINE = re.compile(r'(?m)^(\s*root\s+)"([^"\r\n]+)"([^\S\r\n]*)$')
RELEASE = re.compile(r"site-[a-f0-9]{40}")
TX = re.compile(r"jsont-[a-f0-9]{32}")


def selected(configs=CONFIGS):
    paths = []
    for conf in configs:
        text = checked(conf).read_text(encoding="utf-8")
        matches = ROOT_LINE.findall(text)
        require(len(matches) == 1, "Expected one site root per Ferron profile.")
        root = Path(matches[0][1])
        require(root.parent == NODE and RELEASE.fullmatch(root.name), "Unexpected Ferron release root.")
        paths.append(checked(root))
    require(paths[0] == paths[1], "Ferron listener roots disagree.")
    return paths[0]


def hashes(root):
    return {n: file_hash(root / n) for n in sorted(ENTRIES)}


def copy_atomic(src, dst):
    tmp = dst.with_name("." + dst.name + "-" + uuid.uuid4().hex)
    try:
        shutil.copyfile(checked(src), checked(tmp))
        require(file_hash(tmp) == file_hash(src), "Staged config copy hash differs.")
        os.replace(tmp, dst)
    finally:
        tmp.unlink(missing_ok=True)


def validate_config(conf):
    r = subprocess.run([str(NODE / "ferron.exe"), "validate", "-j", "-c", str(conf)],
                       stdout=subprocess.PIPE, stderr=subprocess.DEVNULL, timeout=10)
    require(r.returncode == 0 and json.loads(r.stdout).get("valid") is True,
            "Ferron configuration validation failed.")


def ps(body, timeout=25):
    return subprocess.run(["powershell.exe", "-NoProfile", "-NonInteractive", "-Command",
                           "$ErrorActionPreference='Stop'; " + body],
                          capture_output=True, text=True, timeout=timeout, check=True).stdout.strip()


def service_state():
    return ps("(Get-Service Ferron,FerronHASeoulMesh | Sort-Object Name | "
              "ForEach-Object { [string]$_.Status }) -join ','", 7)


def service(start):
    verb, target = ("Start", "Running") if start else ("Stop", "Stopped")
    names = ",".join("'" + name + "'" for name in SERVICES)
    enqueue = ("Start-Service -InputObject $s -ErrorAction Stop" if start
               else "Stop-Service -InputObject $s -NoWait -ErrorAction Stop")
    if start:
        enqueue = ("& sc.exe start $s.Name | Out-Null; "
                   "if($LASTEXITCODE -ne 0 -and $LASTEXITCODE -ne 1056){throw 'SCM start failed'}")
    try:
        ps(f"$all=Get-Service -Name {names}; foreach($s in $all){{"
           f"if($s.Status -ne '{target}' -and $s.Status -ne '{verb}Pending'){{{enqueue}}}"
           f"}}; foreach($s in $all){{$s.WaitForStatus('{target}',[TimeSpan]::FromSeconds(24))}}", 55)
    except (subprocess.TimeoutExpired, subprocess.CalledProcessError) as exc:
        raise ValueError(f"Ferron service {verb.lower()} failed or timed out.") from exc
    require(service_state() == f"{target},{target}", f"Ferron services did not reach {target}.")


def probe(expected):
    for bind in LISTENERS:
        for path, name in (("/", "index.html"), ("/embed/", "embed/index.html")):
            r = subprocess.run(["curl.exe", "-q", "--noproxy", "*", "--fail", "--silent",
                                "--connect-timeout", "2", "--max-time", "4", "--connect-to",
                                f"{HOST}:443:{bind}", "-H", "Accept-Encoding: identity",
                                f"https://{HOST}{path}"], capture_output=True, timeout=6)
            require(r.returncode == 0 and digest(r.stdout) == expected[name],
                    "Ferron origin HTTPS bytes did not match.")


def read_manifest(tx, expected):
    archive = checked(tx / "site.zip")
    require(archive.is_file() and archive.stat().st_size <= MAX_SIZE, "Missing or oversized staged bundle.")
    meta, files = bundle(archive.read_bytes(), expected)
    require(meta.get("layout") == FERRON, "Expected the Ferron originals-only release.")
    return meta, files


def staged(tx, expected):
    meta, files = read_manifest(tx, expected)
    before = selected()
    after = checked(NODE / ("site-" + meta["commit"]))
    require(before != after and not after.exists(), "Candidate root exists or is already active.")
    lock = checked(LOCK)
    lock.mkdir()
    try:
        after.mkdir()
        # Keep fingerprinted resources used by existing browser tabs; never copy
        # old HTML, old compressed entrypoint sidecars, or private paths.
        for p in sorted(checked(before / "assets").glob("*")):
            name = "assets/" + p.name
            if ASSET.fullmatch(name):
                original = checked(p).read_bytes()
                require(name not in files or digest(original) == meta["files"][name],
                        "Refusing a fingerprint collision.")
                files.setdefault(name, original)
        for n, data in files.items():
            out = checked(after / n)
            out.parent.mkdir(parents=True, exist_ok=True)
            with out.open("xb") as f:
                f.write(data)
            require(file_hash(out) == digest(data), "Candidate bytes differ on disk.")
        for i, conf in enumerate(CONFIGS):
            old = conf.read_bytes()
            text = old.decode("utf-8")
            new, count = ROOT_LINE.subn(lambda m: m[1] + '"' + after.as_posix() + '"' + m[3], text)
            require(count == 1, "Config root replacement is ambiguous.")
            (tx / f"old-{i}.conf").write_bytes(old)
            (tx / f"new-{i}.conf").write_bytes(new.encode())
            validate_config(tx / f"new-{i}.conf")
        state = {"phase": "staged", "commit": meta["commit"], "archive": expected,
                 "previous": before.as_posix(), "current": after.as_posix(),
                 "previous_hashes": hashes(before), "hashes": hashes(after),
                 "old_config": [file_hash(tx / f"old-{i}.conf") for i in range(2)],
                 "new_config": [file_hash(tx / f"new-{i}.conf") for i in range(2)]}
        require(all(state["previous_hashes"].values()), "Previous entrypoints are missing.")
        write_json(tx / "ferron-state.json", state)
        return state
    finally:
        lock.rmdir()


def activate(tx):
    record = tx / "ferron-state.json"
    state = json.loads(checked(record).read_bytes())
    require(state["phase"] in ("staged", "rolled-back") and selected().as_posix() == state["previous"],
            "Ferron active release changed since staging.")
    meta, _ = read_manifest(tx, state["archive"])
    root = checked(Path(state["current"]))
    lock = checked(LOCK)
    lock.mkdir()
    started = time.monotonic()
    try:
        require(service_state() == "Running,Running", "Both Ferron services must be running.")
        require(all(file_hash(checked(root / n)) == h for n, h in meta["files"].items()),
                "Candidate drifted after staging.")
        require([file_hash(x) for x in CONFIGS] == state["old_config"], "Live configs changed since staging.")
        for tag in ("old", "new"):
            require([file_hash(tx / f"{tag}-{i}.conf") for i in range(2)] == state[tag + "_config"],
                    "Staged configs drifted.")
        def select(tag):
            for i, conf in enumerate(CONFIGS):
                copy_atomic(tx / f"{tag}-{i}.conf", conf)
            require([file_hash(c) for c in CONFIGS] == state[tag + "_config"],
                    "Installed config differs.")
        state.pop("error", None)
        state["phase"] = "switching"
        write_json(record, state)
        stop_started = time.monotonic()
        try:
            service(False)
            select("new")
            service(True)
            state["restart_seconds"] = round(time.monotonic() - stop_started, 1)
            probe(state["hashes"])
            state["phase"] = "pending"
        except Exception as exc:
            service(False)
            select("old")
            service(True)
            probe(state["previous_hashes"])
            state["phase"] = "rolled-back"
            state["error"] = str(exc) if type(exc) is ValueError else type(exc).__name__
        finally:
            # Do not leave a stopped listener if a restore verification fails.
            service(True)
        state["wall_seconds"] = round(time.monotonic() - started, 1)
        write_json(record, state)
        return state
    finally:
        lock.rmdir()


def finalize(tx, confirm, rollback=False):
    record = tx / "ferron-state.json"
    r = json.loads(checked(record).read_bytes())
    if rollback:
        pointer = json.loads(checked(ACTIVE).read_bytes())
        require(r["phase"] == "published" and pointer["transaction"] == tx.name and
                pointer["current"] == r["current"] and selected().as_posix() == r["current"],
                "Only the active release can roll back to its previous slot.")
    else:
        if not confirm and r["phase"] in ("published", "rolled-back", "staged"):
            return r
        require(r["phase"] in ("switching", "pending"), "No unconfirmed Ferron release.")
    lock = checked(LOCK)
    lock.mkdir()
    try:
        if confirm:
            require(r["phase"] == "pending" and selected().as_posix() == r["current"],
                    "Candidate is not active.")
            require(service_state() == "Running,Running" and
                    [file_hash(c) for c in CONFIGS] == r["new_config"], "Live Ferron state differs.")
            write_json(ACTIVE, {"current": r["current"], "previous": r["previous"],
                                "commit": r["commit"], "transaction": tx.name})
            r["phase"] = "published"
        else:
            for i, conf in enumerate(CONFIGS):
                require(file_hash(conf) in (r["old_config"][i], r["new_config"][i]) and
                        file_hash(tx / f"old-{i}.conf") == r["old_config"][i],
                        "Refusing to overwrite a changed live config or invalid backup.")
            try:
                service(False)
                for i, conf in enumerate(CONFIGS):
                    copy_atomic(tx / f"old-{i}.conf", conf)
            finally:
                service(True)
            probe(r["previous_hashes"])
            if rollback:
                write_json(ACTIVE, {"current": r["previous"], "previous": r["current"],
                                    "commit": None, "transaction": tx.name})
            r["phase"] = "rolled-back"
        write_json(record, r)
        return r
    finally:
        lock.rmdir()


def main():
    p = argparse.ArgumentParser()
    p.add_argument("action", choices=("stage", "activate", "status", "confirm", "restore", "rollback"))
    p.add_argument("tx")
    p.add_argument("--sha256")
    a = p.parse_args()
    require(os.name == "nt" and os.environ.get("COMPUTERNAME", "").lower() == "park-win",
            "Expected Seoul Windows.")
    require(TX.fullmatch(a.tx), "Invalid transaction identifier.")
    tx = checked(STORAGE / a.tx)
    require(tx.is_dir(), "Missing transaction.")
    if a.action == "stage":
        r = staged(tx, a.sha256)
    elif a.action == "activate":
        r = activate(tx)
    elif a.action in ("confirm", "restore", "rollback"):
        r = finalize(tx, a.action == "confirm", a.action == "rollback")
    else:
        r = json.loads(checked(tx / "ferron-state.json").read_bytes())
    print(json.dumps({k: v for k, v in r.items() if not k.endswith("_config")}))


if __name__ == "__main__":
    try:
        main()
    except Exception as e:
        print(json.dumps({"error": str(e) if type(e) is ValueError else type(e).__name__}))
        raise SystemExit(1)
