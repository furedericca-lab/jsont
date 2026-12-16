import io
import json
from pathlib import Path
import sys
import tempfile
import unittest
from unittest.mock import patch
import zipfile

sys.path.insert(0, str(Path(__file__).resolve().parents[2] / "scripts"))

import deploy_seoul
import ferron_windows_release as ferron
import static_publish as publish


ASSET = "assets/site-AbCd123_.js"
TX = "jsont-" + "a" * 32


def make_bundle(extra=None):
    files = {name: f"new {name}".encode() for name in publish.MUTABLE}
    files.update({ASSET: b"new asset", publish.BR + ASSET: b"encoded asset",
                  publish.BR + "index.html": b"encoded home"})
    files.update(extra or {})
    meta = {"schema": 1, "commit": "b" * 40,
            "files": {n: publish.digest(b) for n, b in files.items()}}
    data = io.BytesIO()
    with zipfile.ZipFile(data, "w") as z:
        z.writestr("manifest.json", json.dumps(meta))
        for name, content in files.items():
            z.writestr(name, content)
    return data.getvalue()


class PublishTests(unittest.TestCase):
    def setUp(self):
        tmp = tempfile.TemporaryDirectory()
        self.addCleanup(tmp.cleanup)
        d = Path(tmp.name).resolve()
        self.site = d / "site"
        self.storage = d / "transactions"
        self.tx = self.storage / TX
        self.tx.mkdir(parents=True)
        self.put("index.html", b"old home")
        self.put("embed/index.html", b"old embed")
        self.put(publish.BR + "embed/index.html", b"old compressed embed")
        self.put("assets/old-AbCd123_.js", b"last release asset")
        self.baseline = publish.inspect(self.site, self.storage)

    def put(self, name, data):
        p = self.site / name
        p.parent.mkdir(parents=True, exist_ok=True)
        p.write_bytes(data)

    def apply(self, data=None, expected=None):
        data = data if data is not None else make_bundle()
        (self.tx / "site.zip").write_bytes(data)
        return publish.transaction(self.site, self.storage, TX, "apply",
                                   expected=expected or publish.digest(data), baseline=self.baseline)

    def test_publish_and_rollback_keep_cached_assets(self):
        result = self.apply()
        self.assertEqual(result["phase"], "published")
        self.assertEqual((self.site / "index.html").read_bytes(), b"new index.html")
        self.assertFalse((self.site / (publish.BR + "embed/index.html")).exists())
        self.assertEqual((self.site / ASSET).read_bytes(), b"new asset")
        self.assertTrue((self.site / "assets/old-AbCd123_.js").exists())
        restored = publish.transaction(self.site, self.storage, TX, "rollback")
        self.assertEqual(restored["phase"], "rolled-back")
        self.assertEqual(publish.inspect(self.site, self.storage), self.baseline)
        self.assertTrue((self.site / ASSET).exists())
        self.assertFalse((self.site / (publish.BR + "index.html")).exists())
        self.assertEqual((self.site / (publish.BR + "embed/index.html")).read_bytes(), b"old compressed embed")

    def test_release_deflates_originals_without_changing_published_bytes(self):
        old = make_bundle({ASSET: b"synthetic javascript;\n" * 4096})
        meta, files = publish.bundle(old, publish.digest(old))
        data, manifest, _ = deploy_seoul.package(meta["commit"], files)
        self.assertEqual(manifest, meta)
        self.assertEqual(publish.bundle(data, publish.digest(data)), (meta, files))
        self.assertLess(len(data), len(old))
        with zipfile.ZipFile(io.BytesIO(data)) as archive:
            self.assertEqual(archive.getinfo(ASSET).compress_type, zipfile.ZIP_DEFLATED)
            self.assertEqual(archive.getinfo(publish.BR + ASSET).compress_type, zipfile.ZIP_STORED)
        self.assertEqual(self.apply(data)["phase"], "published")
        self.assertEqual((self.site / ASSET).read_bytes(), files[ASSET])
        self.assertEqual((self.site / (publish.BR + ASSET)).read_bytes(), files[publish.BR + ASSET])

    def test_bad_bundle_and_traversal_fail_before_writing(self):
        with self.assertRaisesRegex(ValueError, "Archive checksum"):
            self.apply(expected="0" * 64)
        with self.assertRaisesRegex(ValueError, "Unexpected release path"):
            self.apply(make_bundle({"../index.html": b"not public"}))
        self.assertEqual(publish.inspect(self.site, self.storage), self.baseline)
        self.assertFalse((self.site / ASSET).exists())

    def test_asset_collision_and_changed_baseline_refuse_apply(self):
        self.put(ASSET, b"collision")
        with self.assertRaisesRegex(ValueError, "Fingerprint collision"):
            self.apply()
        self.put("index.html", b"out-of-band newer")
        with self.assertRaisesRegex(ValueError, "since preflight"):
            self.apply()
        self.assertEqual((self.site / "index.html").read_bytes(), b"out-of-band newer")

    def test_failed_entrypoint_write_restores_prior_files(self):
        atomic = publish.atomic

        def simulated_failure(path, data, mode=0o644):
            if path == self.site / "index.html" and data == b"new index.html":
                raise OSError("synthetic write failure")
            atomic(path, data, mode)

        with patch.object(publish, "atomic", simulated_failure):
            with self.assertRaisesRegex(OSError, "synthetic write failure"):
                self.apply()
        self.assertEqual(publish.inspect(self.site, self.storage), self.baseline)
        self.assertEqual(publish.transaction(self.site, self.storage, TX, "status")["phase"], "rolled-back")

    def test_rollback_checks_all_drift_before_replacing_anything(self):
        self.apply()
        self.put("index.html", b"manual modification")
        with self.assertRaisesRegex(ValueError, "live file drifted"):
            publish.transaction(self.site, self.storage, TX, "rollback")
        self.assertEqual((self.site / "embed/index.html").read_bytes(), b"new embed/index.html")

    def test_superseded_transaction_cannot_replace_newer_release(self):
        self.apply()
        next_tx = "jsont-" + "c" * 32
        (self.storage / next_tx).mkdir()
        data = make_bundle({"index.html": b"next release"})
        (self.storage / next_tx / "site.zip").write_bytes(data)
        publish.transaction(self.site, self.storage, next_tx, "apply", expected=publish.digest(data),
                            baseline=publish.inspect(self.site, self.storage))
        with self.assertRaisesRegex(ValueError, "superseded"):
            publish.transaction(self.site, self.storage, TX, "rollback")
        self.assertEqual((self.site / "index.html").read_bytes(), b"next release")

    def test_nginx_root_preflight_rejects_wrong_destination(self):
        conf = self.storage / "nginx.conf"
        conf.write_text(f'http {{\n  root "{self.site.as_posix()}";\n}}\n')
        self.assertEqual(publish.inspect(self.site, self.storage, conf), self.baseline)
        conf.write_text("http {\n  root /elsewhere;\n}\n")
        with self.assertRaisesRegex(ValueError, "matching Nginx"):
            publish.inspect(self.site, self.storage, conf)

    def test_ferron_bundle_has_only_originals_and_rejects_in_place_publish(self):
        legacy = make_bundle()
        meta, files = publish.bundle(legacy, publish.digest(legacy))
        data, manifest, originals = deploy_seoul.package(meta["commit"], files, publish.FERRON)
        self.assertEqual(manifest["layout"], publish.FERRON)
        self.assertEqual(originals, {n: b for n, b in files.items() if not n.startswith(publish.BR)})
        with self.assertRaisesRegex(ValueError, "staged Windows Ferron"):
            self.apply(data)
        self.assertEqual(publish.inspect(self.site, self.storage), self.baseline)

    def test_ferron_stage_copies_old_assets_and_refuses_diverged_roots(self):
        old = self.site.with_name("site-" + "a" * 40)
        self.site.rename(old)
        confs = [old.parent / n for n in ("seoul.conf", "mesh.conf")]
        for conf in confs:
            conf.write_text(f'host {{\n    root "{old.as_posix()}"\n}}\n')
        meta, files = publish.bundle(make_bundle(), publish.digest(make_bundle()))
        data, _, _ = deploy_seoul.package(meta["commit"], files, publish.FERRON)
        (self.tx / "site.zip").write_bytes(data)
        with patch.object(ferron, "NODE", old.parent), patch.object(ferron, "CONFIGS", confs), \
                patch.object(ferron, "LOCK", self.storage / "lock"), \
                patch.object(ferron, "validate_config") as validate:
            confs[1].write_text(f'root "{old.parent.as_posix()}/site-{"c" * 40}"\n')
            with self.assertRaisesRegex(ValueError, "roots disagree"):
                ferron.selected(confs)
            confs[1].write_text(confs[0].read_text())
            with patch.object(ferron, "selected", return_value=old):
                result = ferron.staged(self.tx, publish.digest(data))
            self.assertEqual(result["phase"], "staged")
            validate.assert_called()
        new = Path(result["current"])
        self.assertEqual((new / "assets/old-AbCd123_.js").read_bytes(), b"last release asset")
        self.assertFalse((new / publish.BR).exists())
        self.assertEqual((old / "index.html").read_bytes(), b"old home")

    def test_symlink_path_is_rejected_on_posix(self):
        if sys.platform == "win32":
            self.skipTest("Windows symlink creation can require an extra privilege")
        (self.site / ASSET).symlink_to(self.site / "index.html")
        with self.assertRaisesRegex(ValueError, "Symlink or reparse"):
            self.apply()


if __name__ == "__main__":
    unittest.main()
