import argparse
import base64
import io
import ipaddress
import json
from pathlib import Path
import re
import subprocess as sp
import sys
import tarfile
import tempfile
import uuid
import zipfile
import zlib

from static_publish import BR, ENTRIES, FERRON, TX, bundle, digest, require


REPO = Path(__file__).resolve().parent.parent
SEOUL = "https://jsont.mofahub.com"
TARGET_ROOT = "C:/ProgramData/SeoulJsonT/releases/702189a5ef395c09463f5a37371f3fd023341082"
STORAGE = "C:/ProgramData/SeoulDoH/rollback"
CONF = "C:/ProgramData/SeoulDoH/nginx.conf"


def build(revision, profile=None):
    require(re.fullmatch(r"[0-9a-f]{40}", revision or ""), "Use a full Git commit SHA.")
    sha = sp.check_output(["git", "rev-parse", "--verify", revision + "^{commit}"], cwd=REPO, text=True).strip()
    require(sha == revision, "The revision must be a commit, not a tag object.")
    with tempfile.TemporaryDirectory(prefix="jsont-build-") as d:
        work = Path(d)
        source = sp.check_output(["git", "archive", sha], cwd=REPO)
        with tarfile.open(fileobj=io.BytesIO(source)) as archive:
            archive.extractall(work, filter="data")
        for argv in (["npm", "ci", "--no-audit", "--no-fund"], ["npm", "run", "build"]):
            sp.run(argv, cwd=work, check=True)
        root = work / "dist"
        notices(work, root)
        sp.run(["node", str(work / "scripts/precompress.mjs"), str(root)], cwd=work, check=True)
        files = {p.relative_to(root).as_posix(): p.read_bytes() for p in sorted(root.rglob("*")) if p.is_file()}
    return package(sha, files, profile)


def package(sha, files, profile=None):
    if profile == FERRON:
        files = {n: b for n, b in files.items() if not n.startswith(BR)}
    manifest = {"schema": 1, "commit": sha, "files": {n: digest(b) for n, b in files.items()}}
    if profile == FERRON:
        manifest["layout"] = FERRON
    result = io.BytesIO()
    with zipfile.ZipFile(result, "w") as archive:
        archive.writestr(zipfile.ZipInfo("manifest.json"), json.dumps(manifest, sort_keys=True).encode(),
                         compress_type=zipfile.ZIP_DEFLATED, compresslevel=9)
        for name, data in files.items():
            # HTTP Brotli siblings are already compressed. Deflate originals
            # only for transfer; the manifest still hashes the exact files.
            method = zipfile.ZIP_STORED if name.startswith(BR) else zipfile.ZIP_DEFLATED
            archive.writestr(zipfile.ZipInfo(name), data, compress_type=method, compresslevel=9)
    data = result.getvalue()
    bundle(data, digest(data))
    return data, manifest, files


def notices(work, root):
    packages = (
        ("@jmespath-community/jmespath", "1.6.0", "MPL-2.0.txt"),
        ("brotli-wasm", "3.0.1", "brotli-wasm-Apache-2.0.txt"),
    )
    (root / "licenses").mkdir(exist_ok=True)
    for package, version, license_name in packages:
        path = work / "node_modules" / package
        require(json.loads((path / "package.json").read_bytes())["version"] == version,
                "Review the release notices when changing the licensed dependency versions.")
        (root / "licenses" / license_name).write_bytes((path / "LICENSE").read_bytes())
    (root / "third-party-notices.txt").write_bytes((
        "JSONT Workbench includes JMESPath Community 1.6.0 under the Mozilla Public\n"
        "License 2.0 (MPL-2.0). The upstream source for the shipped version is available at:\n"
        "https://github.com/jmespath-community/typescript-jmespath/tree/444b638fbecd45eb453c01b5237d9f075cf0ac43\n"
        "\nThe MPL-2.0 license text is available at /licenses/MPL-2.0.txt.\n\n"
        "This build also includes brotli-wasm, licensed under Apache 2.0.\n"
        "See /licenses/brotli-wasm-Apache-2.0.txt.\n"
    ).encode())


def operator_path(path):
    require(re.fullmatch(r"(?:[A-Za-z]:)?/[A-Za-z0-9_./-]+", path) and
            not set(path.split("/")) & {".", ".."} and not path.endswith("/"),
            "Use absolute operator paths without spaces or dot segments.")
    return path


def ssh_result(argv):
    r = sp.run(["ok-skill", "spica-remote", *argv], capture_output=True, text=True, timeout=125)
    env = json.loads(r.stdout)
    data = env.get("data") or {}
    require(not data.get("output", {}).get("stdout", {}).get("truncated"), "Remote output was truncated.")
    if not env.get("success") or r.returncode:
        code = (env.get("error") or {}).get("code") or "unknown"
        try:
            detail = json.loads(data.get("stdout") or "{}").get("error")
        except (ValueError, AttributeError):
            detail = None
        raise ValueError(f"Remote operation failed ({code})" + (f": {detail}" if detail else "."))
    return data


def remote(a, op, tx=None, **args):
    payload = base64.b64encode(zlib.compress(Path(__file__).with_name("static_publish.py").read_bytes(), 9)).decode()
    command = f'{a.remote_python} -c "import base64,zlib;exec(zlib.decompress(base64.b64decode(\'{payload}\')))" {op}'
    command += f" --root {a.site_root} --storage {a.transactions}"
    if a.nginx_conf:
        command += " --nginx-conf " + a.nginx_conf
    if tx:
        require(TX.fullmatch(tx), "Invalid transaction ID.")
        command += " --tx " + tx
    for name, value in args.items():
        require(re.fullmatch(r"[0-9a-f]{64}", value or ""), "Invalid verification hash.")
        command += f" --{name} {value}"
    require(len(command) < 7800, "Remote command exceeds the portable transport limit.")
    return json.loads(ssh_result(["exec", a.target, command, "--no-daemon", "--timeout", "105"])["stdout"])


def upload(a, tx, path):
    root = a.transactions
    if re.match(r"^[A-Za-z]:", root):
        root = "/" + root
    ssh_result(["upload", a.target, str(path), f"{root}/{tx}/site.zip", "--no-progress", "--timeout", "90"])


def public_curl(a):
    if a.public_proxy:
        require(a.profile == FERRON and not a.resolve_ip, "Public proxy requires Ferron and normal public DNS.")
        return ["curl", "--noproxy", "", "--proxy", "http://127.0.0.1:17890",
                "--max-time", "12", "--connect-timeout", "5", "-sS"]
    host = a.url.removeprefix("https://")
    ip = a.resolve_ip
    if not ip and a.url == SEOUL:
        data = sp.check_output(
            ["curl", "-fsS", "--max-time", "8", "https://dns.google/resolve?name=jsont.mofahub.com&type=AAAA"],
            text=True,
        )
        ip = next((r["data"] for r in json.loads(data).get("Answer", []) if r["type"] == 28), None)
        require(ip is not None, "Public Seoul IPv6 record could not be resolved.")
    resolve = []
    if ip:
        addr = ipaddress.ip_address(ip)
        resolve = ["--resolve", f"{host}:443:{'[' + str(addr) + ']' if addr.version == 6 else addr}"]
    return ["curl", "--noproxy", "*", "--max-time", "12", "--connect-timeout", "4", "-sS", *resolve]


def get(a, curl, path, encoding="identity", status=200):
    with tempfile.TemporaryDirectory(prefix="jsont-http-") as d:
        headers, body = Path(d) / "headers", Path(d) / "body"
        url = a.url + path
        if a.profile == FERRON and getattr(a, "fresh", False):
            url += "?jsont_verify=" + uuid.uuid4().hex
        r = sp.run([*curl, "--compressed", "-D", str(headers), "-o", str(body), "-w", "%{http_code}",
                    "-H", f"Accept-Encoding: {encoding}", url], capture_output=True, text=True)
        require(r.returncode == 0 and r.stdout == str(status), f"Public HTTPS check failed: {path} ({encoding}).")
        codings = re.findall(r"(?im)^content-encoding:\s*([^\r\n]+)", headers.read_text(encoding="latin-1"))
        expected = {"identity": [], "br, gzip": ["br"], "gzip": ["gzip"]}[encoding]
        require(codings == expected, f"Unexpected public content encoding: {path} ({encoding}).")
        return digest(body.read_bytes())


def public_entries(a, curl, hashes):
    for n in sorted(ENTRIES):
        path = "/" if n == "index.html" else "/embed/"
        require(get(a, curl, path) == hashes[n], f"Public entrypoint differs from expected release: {path}.")


def make_parser():
    p = argparse.ArgumentParser(description="Build and publish a pinned JSONT commit with a verified rollback.")
    p.add_argument("action", choices=("build", "verify", "preflight", "deploy", "status", "rollback"))
    p.add_argument("--commit")
    p.add_argument("--output", type=Path, help="New ZIP file for the build command")
    p.add_argument("--archive", type=Path, help="Verified staged ZIP for public Ferron acceptance")
    p.add_argument("--sha256", help="SHA-256 of the staged ZIP")
    p.add_argument("--fresh", action="store_true", help="Bypass old edge cache during origin cutover acceptance")
    p.add_argument("--tx")
    p.add_argument("--apply", action="store_true")
    p.add_argument("--target", default="managed:seoul")
    p.add_argument("--profile", choices=(FERRON, "legacy-nginx", "custom"))
    p.add_argument("--site-root")
    p.add_argument("--transactions")
    p.add_argument("--spica-public-proxy", dest="public_proxy", action="store_true",
                   help="Use Spica's existing loopback proxy for verified public HTTPS")
    p.add_argument("--nginx-conf", help="Optional target-side check of the Nginx static root")
    p.add_argument("--remote-python", choices=("python", "python3"), default="python")
    p.add_argument("--url", default=SEOUL)
    p.add_argument("--resolve-ip", help="Optional public address override; TLS still verifies the URL hostname")
    p.add_argument("--expect-compression", action="store_true", help="Require br preference and gzip fallback on non-Seoul profiles")
    return p


def main():
    p = make_parser()
    a = p.parse_args()
    if a.action in ("deploy", "rollback") and not a.apply:
        p.error("deploy and rollback require --apply")
    if a.action in ("status", "rollback") and not TX.fullmatch(a.tx or ""):
        p.error("status and rollback require a valid --tx")
    if a.action in ("build", "deploy") and not re.fullmatch(r"[0-9a-f]{40}", a.commit or ""):
        p.error("build and deploy require a full --commit SHA")
    a.profile = a.profile or (FERRON if a.target == "managed:seoul" else "custom")
    if a.profile == FERRON:
        require(a.target == "managed:seoul" and a.url == SEOUL and not a.nginx_conf,
                "The Ferron profile requires the saved Seoul endpoint and public name.")
        require(a.action in ("build", "verify"), "Use ferron_windows_release.py for Seoul Ferron release operations.")
    else:
        a.site_root, a.transactions = a.site_root or TARGET_ROOT, a.transactions or STORAGE
        if a.profile == "legacy-nginx":
            a.nginx_conf = a.nginx_conf or CONF
    if a.action == "build":
        require(a.output is not None and not a.output.exists(), "Provide a new --output ZIP path.")
        archive, meta, _ = build(a.commit, a.profile)
        with a.output.open("xb") as f:
            f.write(archive)
        print(json.dumps({"commit": meta["commit"], "sha256": digest(archive), "files": len(meta["files"])}))
        return

    if a.action == "verify":
        require(a.profile == FERRON and a.archive is not None and
                re.fullmatch(r"[0-9a-f]{64}", a.sha256 or ""), "Ferron verification needs the staged ZIP and its SHA-256.")
        meta, files = bundle(a.archive.read_bytes(), a.sha256)
        require(meta.get("layout") == FERRON, "Expected a Ferron originals-only ZIP.")
        curl = public_curl(a)
        public_entries(a, curl, meta["files"])
        n = max((n for n in files if n.startswith("assets/") and n.endswith(".js")), key=lambda n: len(files[n]))
        for encoding in ("br, gzip", "gzip"):
            require(get(a, curl, "/" + n, encoding) == meta["files"][n], "Public compressed asset hash differs.")
        get(a, curl, "/" + BR + n, status=404)
        get(a, curl, "/dns-query", status=404)
        print(json.dumps({"commit": meta["commit"], "phase": "public-verified", "cache_bypass": a.fresh}))
        return

    operator_path(a.site_root)
    operator_path(a.transactions)
    if a.nginx_conf:
        operator_path(a.nginx_conf)
    require(re.fullmatch(r"https://[A-Za-z0-9-]+(?:\.[A-Za-z0-9-]+)+", a.url), "Use an HTTPS origin with no path or port.")
    if a.action == "status":
        print(json.dumps(remote(a, "status", a.tx)))
        return
    if a.action == "rollback":
        print(json.dumps(remote(a, "rollback", a.tx)))
        current = remote(a, "inspect")["entries"]
        public_entries(a, public_curl(a), current)
        print("Rollback verified over public HTTPS.")
        return

    curl = public_curl(a)
    baseline = remote(a, "inspect")
    public_entries(a, curl, baseline["entries"])
    if a.action == "preflight":
        print(json.dumps(baseline))
        return
    archive, meta, files = build(a.commit, a.profile)
    tx = "jsont-" + uuid.uuid4().hex
    print(f"Transaction: {tx}", flush=True)
    remote(a, "reserve", tx)
    with tempfile.TemporaryDirectory(prefix="jsont-release-") as d:
        path = Path(d) / "site.zip"
        path.write_bytes(archive)
        upload(a, tx, path)
    try:
        result = remote(a, "apply", tx, archive=digest(archive),
                        home=baseline["entries"]["index.html"], embed=baseline["entries"]["embed/index.html"])
        require(result.get("phase") == "published" and result.get("commit") == meta["commit"],
                "Remote publication state is unexpected.")
    except Exception as e:
        raise ValueError(f"{e} Inspect transaction with status --tx {tx} before retrying.") from e
    try:
        public_entries(a, curl, meta["files"])
        if a.profile == "legacy-nginx" or a.expect_compression:
            n = max((n for n in files if n.endswith(".js") and BR + n in files and n.startswith("assets/")),
                    key=lambda n: len(files[n]))
            for encoding in ("br, gzip", "gzip"):
                require(get(a, curl, "/" + n, encoding) == meta["files"][n],
                        "Public compressed asset decoded to unexpected bytes.")
            get(a, curl, "/" + BR + n, status=404)
    except Exception as e:
        print(f"Public acceptance failed: {e}. Rolling back {tx}.", file=sys.stderr, flush=True)
        restored = remote(a, "rollback", tx)
        require(restored.get("phase") == "rolled-back", "Rollback not confirmed by the target.")
        public_entries(a, curl, baseline["entries"])
        raise ValueError("Public acceptance failed; previous entrypoints were restored and verified.") from e
    print(json.dumps(result))
    print("Published and verified over public HTTPS.")


if __name__ == "__main__":
    try:
        main()
    except (OSError, ValueError, KeyError, sp.SubprocessError) as e:
        print(f"Publication stopped: {e}", file=sys.stderr)
        sys.exit(1)
