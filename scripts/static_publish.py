import argparse
import hashlib
import io
import json
import os
from pathlib import Path, PurePosixPath
import re
import stat
import sys
import tempfile
import time
import zipfile


BR = "__jsont_brotli/"
FERRON = "ferron-dynamic"
ENTRIES = {"index.html", "embed/index.html"}
MUTABLE = ENTRIES | {
    "third-party-notices.txt", "licenses/MPL-2.0.txt",
    "licenses/brotli-wasm-Apache-2.0.txt",
}
ASSET = re.compile(r"assets/[\w.-]+-[A-Za-z0-9_-]{8}\.(?:js|mjs|css|wasm|svg)", re.ASCII)
SHA = re.compile(r"[a-f0-9]{64}")
TX = re.compile(r"jsont-[a-f0-9]{32}")
MAX_SIZE = 100 * 1024 * 1024


def require(condition, message):
    if not condition:
        raise ValueError(message)


def digest(data):
    return hashlib.sha256(data).hexdigest()


def checked(path):
    for component in reversed((path, *path.parents)):
        try:
            s = component.lstat()
        except FileNotFoundError:
            continue
        require(
            not stat.S_ISLNK(s.st_mode) and not
            getattr(s, "st_file_attributes", 0) & stat.FILE_ATTRIBUTE_REPARSE_POINT,
            "Symlink or reparse point in publication path.",
        )
    return path


def file_hash(path):
    checked(path)
    if not path.exists():
        return None
    require(path.is_file(), "Expected a regular file.")
    with path.open("rb") as f:
        return hashlib.file_digest(f, "sha256").hexdigest()


def atomic(path, data, mode=0o644):
    checked(path)
    if not path.parent.exists():
        missing = [p for p in path.parents if not p.exists()]
        for p in reversed(missing):
            p.mkdir(mode=0o755)
            if os.name != "nt":
                p.chmod(0o755)
    fd, name = tempfile.mkstemp(prefix=".jsont-", dir=path.parent)
    try:
        with os.fdopen(fd, "wb") as f:
            f.write(data)
            f.flush()
            os.fsync(f.fileno())
            if os.name != "nt":
                os.fchmod(f.fileno(), mode)
        for attempt in range(10):
            try:
                os.replace(name, path)
                break
            except PermissionError:
                if attempt == 9:
                    raise
                time.sleep(.15)
    finally:
        Path(name).unlink(missing_ok=True)


def write_json(path, data):
    atomic(path, json.dumps(data, sort_keys=True).encode(), 0o600)


def allowed(name):
    normal = name.removeprefix(BR)
    return normal in MUTABLE or ASSET.fullmatch(normal)


def bundle(data, expected):
    require(len(data) <= MAX_SIZE and digest(data) == expected, "Archive checksum mismatch.")
    with zipfile.ZipFile(io.BytesIO(data)) as z:
        info = z.infolist()
        require(0 < len(info) <= 1024 and sum(i.file_size for i in info) <= MAX_SIZE,
                "Release size or entry count exceeds the limit.")
        names = [i.filename for i in info]
        require(len(set(n.casefold() for n in names)) == len(names) and "manifest.json" in names,
                "Missing manifest or duplicate archive entry.")
        meta = json.loads(z.read("manifest.json"))
        require(meta.get("schema") == 1 and re.fullmatch(r"[0-9a-f]{40}", meta.get("commit", "")),
                "Invalid release metadata.")
        hashes = meta.get("files")
        require(isinstance(hashes, dict) and set(hashes) == set(names) - {"manifest.json"} and
                MUTABLE <= set(hashes), "Release file list does not match the manifest.")
        require(all(allowed(n) and (not n.startswith(BR) or n.removeprefix(BR) in hashes)
                    for n in hashes), "Unexpected release path or orphan Brotli file.")
        if meta.get("layout") == FERRON:
            require(not any(n.startswith(BR) for n in hashes), "Ferron bundles must not contain internal variants.")
        else:
            require("layout" not in meta and any(n.startswith(BR + "assets/") for n in hashes),
                    "Unknown release layout or missing Brotli assets.")
        files = {n: z.read(n) for n in hashes}
        require(all(digest(b) == hashes[n] for n, b in files.items()), "Release file checksum mismatch.")
        return meta, files


def join(root, rel):
    require(allowed(rel), "Unexpected publication path.")
    return checked(root.joinpath(*PurePosixPath(rel).parts))


def inspect(root, storage, nginx_conf=None):
    require(root.is_absolute() and storage.is_absolute(), "Site and transaction roots must be absolute.")
    require(checked(root).is_dir() and checked(storage).is_dir(), "Site or transaction root is missing.")
    require(not root.is_relative_to(storage) and not storage.is_relative_to(root),
            "Site and transaction roots must not overlap.")
    require(root.stat().st_dev == storage.stat().st_dev, "Site and transaction roots must share a filesystem.")
    if nginx_conf:
        data = checked(nginx_conf).read_text(encoding="utf-8-sig")
        expected = root.as_posix().rstrip("/")
        declared = re.findall(r'(?m)^\s*root\s+"?([^";\r\n]+?)"?\s*;', data)
        norm = lambda v: os.path.normcase(v.replace("\\", "/").rstrip("/"))
        require(sum(norm(v) == norm(expected) for v in declared) == 1,
                "Expected exactly one matching Nginx site root.")
    return {n: file_hash(join(root, n)) for n in sorted(ENTRIES)}


def restore(root, tx, plan):
    for row in plan["mutable"]:
        target = join(root, row["name"])
        current = file_hash(target)
        require(current in (row["old"], row["new"]), "Refusing rollback: live file drifted.")
        if row["old"] is not None:
            backup = join(tx / "before", row["name"])
            require(file_hash(backup) == row["old"], "Refusing rollback: backup checksum differs.")
    for row in reversed(plan["mutable"]):
        target = join(root, row["name"])
        if file_hash(target) == row["old"]:
            continue
        if row["old"] is None:
            target.unlink()
        else:
            atomic(target, join(tx / "before", row["name"]).read_bytes(), row["mode"])


def transaction(root, storage, txid, operation, *, expected=None, baseline=None):
    require(TX.fullmatch(txid), "Invalid transaction ID.")
    tx = checked(storage / txid)
    require(tx.is_dir(), "Transaction directory missing.")
    control = checked(storage / "jsont-active.json")
    record = checked(tx / "state.json")
    if operation == "status":
        return json.loads(record.read_bytes()) if record.is_file() else {"phase": "reserved", "id": txid}
    lock = checked(storage / "jsont-publication.lock")
    require(not lock.exists(), "Publication is locked; inspect the operator transaction before retrying.")
    lock.mkdir(mode=0o700)
    try:
        active = json.loads(control.read_bytes()) if control.is_file() else None
        if operation == "rollback":
            require(record.is_file(), "Transaction has no rollback record.")
            plan = json.loads(record.read_bytes())
            require(plan["site"] == root.as_posix() and plan["phase"] in ("applying", "published") and
                    (active == txid or (plan["phase"] == "applying" and active == plan["previous"])),
                    "Cannot roll back an inactive or superseded transaction.")
            restore(root, tx, plan)
            write_json(control, plan["previous"])
            plan["phase"] = "rolled-back"
            write_json(record, plan)
            return plan

        require(not record.exists(), "This transaction has already been used.")
        if active is not None:
            require(TX.fullmatch(active), "Invalid active transaction marker.")
            prior = checked(storage / active / "state.json")
            require(json.loads(prior.read_bytes())["site"] == root.as_posix(),
                    "The active transaction belongs to another site root.")
        require(isinstance(baseline, dict) and inspect(root, storage) == baseline,
                "Live homepage or embed changed since preflight.")
        archive = checked(tx / "site.zip")
        require(archive.is_file() and archive.stat().st_size <= MAX_SIZE, "Missing or oversized release bundle.")
        meta, files = bundle(archive.read_bytes(), expected)
        require(meta.get("layout") != FERRON, "Use the staged Windows Ferron release manager.")
        static = sorted(n for n in files if n.removeprefix(BR) not in MUTABLE)
        for n in static:
            require(file_hash(join(root, n)) in (None, meta["files"][n]),
                    "Fingerprint collision: refusing to overwrite an immutable asset.")
        mutable = []
        for n in sorted(MUTABLE | {BR + n for n in MUTABLE},
                        key=lambda n: (n.removeprefix(BR) in ENTRIES, n.removeprefix(BR), n.startswith(BR))):
            path = join(root, n)
            old = file_hash(path)
            new = meta["files"].get(n)
            if old == new:
                continue
            mode = path.stat().st_mode & 0o777 if old is not None and os.name != "nt" else 0o644
            if old is not None:
                atomic(join(tx / "before", n), path.read_bytes(), 0o600)
            mutable.append({"name": n, "old": old, "new": new, "mode": mode})
        plan = {"phase": "applying", "id": txid, "commit": meta["commit"], "site": root.as_posix(),
                "archive": expected, "previous": active, "mutable": mutable}
        write_json(record, plan)
        try:
            for n in static:
                dest = join(root, n)
                if file_hash(dest) is None:
                    atomic(dest, files[n])
            for row in mutable:
                dest = join(root, row["name"])
                require(file_hash(dest) == row["old"], "Live file changed during publication.")
                if row["new"] is None:
                    dest.unlink()
                else:
                    atomic(dest, files[row["name"]], row["mode"])
            require(all(file_hash(join(root, n)) == h for n, h in meta["files"].items()),
                    "Installed file checksum mismatch.")
            write_json(control, txid)
            plan["phase"] = "published"
            write_json(record, plan)
        except Exception:
            restore(root, tx, plan)
            write_json(control, active)
            plan["phase"] = "rolled-back"
            write_json(record, plan)
            raise
        return plan
    finally:
        lock.rmdir()


def main():
    p = argparse.ArgumentParser()
    p.add_argument("operation", choices=("inspect", "reserve", "apply", "rollback", "status"))
    p.add_argument("--root", type=Path, required=True)
    p.add_argument("--storage", type=Path, required=True)
    p.add_argument("--nginx-conf", type=Path)
    p.add_argument("--tx")
    p.add_argument("--archive")
    p.add_argument("--home")
    p.add_argument("--embed")
    a = p.parse_args()
    try:
        current = inspect(a.root, a.storage, a.nginx_conf)
        if a.operation == "inspect":
            result = {"entries": current, "platform": sys.platform}
        elif a.operation == "reserve":
            require(all(current.values()) and TX.fullmatch(a.tx or ""), "Missing live homepage, embed or transaction ID.")
            checked(a.storage / a.tx).mkdir(mode=0o700)
            result = {"id": a.tx}
        else:
            if a.operation == "apply":
                require(all(SHA.fullmatch(v or "") for v in (a.archive, a.home, a.embed)),
                        "Expected archive and live entrypoint hashes.")
            plan = transaction(a.root, a.storage, a.tx or "", a.operation,
                               expected=a.archive, baseline={"index.html": a.home, "embed/index.html": a.embed})
            result = {k: v for k, v in plan.items() if k != "mutable"}
        print(json.dumps(result))
    except (ValueError, OSError, zipfile.BadZipFile, KeyError, TypeError) as e:
        print(json.dumps({"error": str(e) if type(e) is ValueError else type(e).__name__}))
        sys.exit(1)


if __name__ == "__main__":
    main()
