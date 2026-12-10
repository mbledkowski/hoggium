import os
import shutil
import hashlib
import tempfile
import subprocess
from pathlib import Path

import unittest

SCRIPT = Path(__file__).resolve().parents[1] / "sync-upstream"
BINARY = "fixture [1].bin"
ORIGINAL = b"\x00original\n"
UPDATED = b"\x00updated\n"


@unittest.skipUnless(shutil.which("git") and shutil.which("git-lfs"), "requires Git and Git LFS")
class TestSyncUpstream(unittest.TestCase):
    def setUp(self) -> None:
        scratch = tempfile.TemporaryDirectory()
        self.addCleanup(scratch.cleanup)
        root = Path(scratch.name)
        self.env = {"PATH": os.environ["PATH"], "HOME": str(root), "GIT_CONFIG_NOSYSTEM": "1", "LC_ALL": "C"}
        self.upstream = root / "upstream"
        self.fork = root / "fork"
        for path, branch in ((self.upstream, "master"), (self.fork, "main")):
            path.mkdir()
            self.git(path, "init", "-b", branch)
            self.git(path, "config", "user.name", "Sync test")
            self.git(path, "config", "user.email", "sync@example.invalid")
        (self.upstream / "shared.txt").write_text("base\n")
        (self.upstream / BINARY).write_bytes(ORIGINAL)
        self.git(self.upstream, "add", ".")
        self.git(self.upstream, "commit", "-m", "upstream base")
        self.base = self.git(self.upstream, "rev-parse", "HEAD")

        self.git(self.fork, "remote", "add", "upstream", str(self.upstream))
        self.git(self.fork, "fetch", "upstream")
        (self.fork / "shared.txt").write_text("base\n")
        (self.fork / "fork-only.txt").write_text("keep me\n")
        (self.fork / BINARY).write_bytes(ORIGINAL)
        self.git(self.fork, "lfs", "install", "--local")
        self.git(self.fork, "lfs", "track", "*.bin")
        self.git(self.fork, "add", ".")
        self.git(self.fork, "commit", "-m", "fork base")
        self.fork_tip = self.git(self.fork, "rev-parse", "HEAD")

    def git(self, cwd: Path, *args: str) -> str:
        return subprocess.check_output(["git", *args], cwd=cwd, env=self.env, text=True, stderr=subprocess.PIPE).strip()

    def sync(self, *args: str) -> subprocess.CompletedProcess[str]:
        return subprocess.run(["bash", str(SCRIPT), *args], cwd=self.fork, env=self.env, text=True, capture_output=True)

    def update_upstream(self, *, rewrite: bool = False) -> str:
        if rewrite:
            self.git(self.upstream, "switch", "--orphan", "rewritten")
        (self.upstream / "shared.txt").write_text("upstream update\n")
        (self.upstream / BINARY).write_bytes(UPDATED)
        self.git(self.upstream, "add", ".")
        self.git(self.upstream, "commit", "-m", "upstream update")
        if rewrite:
            self.git(self.upstream, "branch", "-f", "master", "HEAD")
        return self.git(self.upstream, "rev-parse", "HEAD")

    def assert_staged_pointer(self) -> None:
        pointer = self.git(self.fork, "show", f":{BINARY}")
        self.assertIn(f"oid sha256:{hashlib.sha256(UPDATED).hexdigest()}", pointer)
        self.assertIn(f"size {len(UPDATED)}", pointer)
        self.assertEqual((self.fork / BINARY).read_bytes(), UPDATED)

    def test_force_update_stages_only_the_snapshot_delta(self) -> None:
        tip = self.update_upstream(rewrite=True)
        result = self.sync("--base", self.base)
        self.assertEqual(result.returncode, 0, result.stderr)
        self.assertEqual(self.git(self.fork, "rev-parse", "HEAD"), self.fork_tip)
        self.assertEqual(self.git(self.fork, "show", ":shared.txt"), "upstream update")
        self.assertEqual(self.git(self.fork, "show", ":fork-only.txt"), "keep me")
        self.assert_staged_pointer()

        trailer = f"Upstream-Snapshot: {tip}"
        self.assertIn(trailer, result.stdout)
        self.git(self.fork, "commit", "-m", "sync", "-m", trailer)
        parents = self.git(self.fork, "show", "-s", "--format=%P", "HEAD")
        self.assertEqual(parents, self.fork_tip)

        result = self.sync()
        self.assertEqual(result.returncode, 0, result.stderr)
        self.assertEqual(self.git(self.fork, "status", "--porcelain"), "")
        self.assertIn(tip, result.stdout)

    def test_conflict_leaves_text_unresolved_and_stages_clean_lfs_update(self) -> None:
        (self.fork / "shared.txt").write_text("fork update\n")
        self.git(self.fork, "commit", "-am", "fork update")
        before = self.git(self.fork, "rev-parse", "HEAD")
        tip = self.update_upstream()

        result = self.sync("--base", self.base)
        self.assertEqual(result.returncode, 1, result.stdout + result.stderr)
        self.assertEqual(self.git(self.fork, "rev-parse", "HEAD"), before)
        self.assertEqual(self.git(self.fork, "diff", "--name-only", "--diff-filter=U"), "shared.txt")
        self.assertEqual(self.git(self.fork, "show", ":2:shared.txt"), "fork update")
        self.assertEqual(self.git(self.fork, "show", ":3:shared.txt"), "upstream update")
        self.assert_staged_pointer()
        self.assertIn(f"Upstream-Snapshot: {tip}", result.stdout)

    def test_refuses_missing_baseline_and_dirty_checkout(self) -> None:
        self.update_upstream()
        result = self.sync()
        self.assertNotEqual(result.returncode, 0)
        self.assertIn("--base", result.stderr)
        (self.fork / "shared.txt").write_text("uncommitted\n")
        result = self.sync("--base", self.base)
        self.assertNotEqual(result.returncode, 0)
        self.assertIn("clean", result.stderr)
        self.assertEqual((self.fork / "shared.txt").read_text(), "uncommitted\n")
        self.assertEqual(self.git(self.fork, "diff", "--cached", "--name-only"), "")

    def test_protects_fork_automation_from_upstream_workflow_changes(self) -> None:
        workflows = Path(".github/workflows")
        fork_workflow = workflows / "fork.yml"
        fork_dependabot = Path(".github/dependabot.yml")
        fork_action = Path(".github/actions/fork-action/action.yml")
        fork_depot_workflow = Path(".depot/workflows/fork.yml")
        fork_workflow_plan_readme = Path("tools/workflow-plan/README.md")
        fork_pre_push = Path(".husky/pre-push")
        fork_gitmodules = Path(".gitmodules")
        fork_files = (
            (fork_workflow, "name: fork\n"),
            (fork_dependabot, "version: 2\n"),
            (fork_action, "name: fork-action\n"),
            (fork_depot_workflow, "name: fork-depot\n"),
            (fork_workflow_plan_readme, "# fork workflow-plan\n"),
            (fork_pre_push, "#!/bin/sh\n"),
            (fork_gitmodules, '[submodule "tools/rust-node-container"]\n\tpath = tools/rust-node-container\n'),
        )
        for path, text in fork_files:
            (self.fork / path).parent.mkdir(parents=True, exist_ok=True)
            (self.fork / path).write_text(text)
        self.git(self.fork, "add", ".github", ".depot", ".husky", ".gitmodules", "tools/workflow-plan")
        self.git(self.fork, "commit", "-m", "fork automation")

        # (path, content at automation_base, content at tip; None = absent)
        upstream_files = (
            (workflows / "changed.yml", "name: before\n", "name: after\n"),
            (workflows / "deleted.yml", "name: doomed\n", None),
            (workflows / "added.yml", None, "name: sneaky\n"),
            (Path(".github/dependabot.yml"), "version: 2\n", "version: upstream\n"),
            (Path(".github/dependabot.yaml"), None, "version: 2\n"),
            (
                Path(".github/actions/paths-filter/src/filter.ts"),
                "export const before = 1\n",
                "export const after = 1\n",
            ),
            (Path(".github/actions/deleted/action.yml"), "name: doomed\n", None),
            (Path(".github/actions/added/action.yml"), None, "name: sneaky\n"),
            (Path(".depot/workflows/ci-backend.yml"), "name: before\n", "name: after\n"),
            (Path(".depot/workflows/added.yml"), None, "name: sneaky\n"),
            (Path(".depot/actions/pnpm-install/action.yml"), "name: before\n", "name: after\n"),
            (Path(".depot/mirror-deltas/setup-pnpm.diff"), "-- before\n", None),
            (Path(".depot/mirror-deltas/added.diff"), None, "-- sneaky\n"),
            (Path(".husky/pre-push"), "#!/bin/sh\n# before\n", "#!/bin/sh\n# after\n"),
            (Path(".husky/_/husky.sh"), None, "# sneaky\n"),
            (Path(".gitmodules"), '[submodule "upstream"]\n', '[submodule "changed"]\n'),
            (Path("tools/workflow-plan/README.md"), "# upstream before\n", "# upstream after\n"),
            (Path("tools/workflow-plan/tests/workflows.test.ts"), "test('before')\n", "test('after')\n"),
            (Path("tools/workflow-plan/tests/backend-diff.test.ts"), "test('doomed')\n", None),
            (Path("tools/workflow-plan/tests/added.test.ts"), None, "test('sneaky')\n"),
        )
        for path, before, _ in upstream_files:
            if before is not None:
                (self.upstream / path).parent.mkdir(parents=True, exist_ok=True)
                (self.upstream / path).write_text(before)
        self.git(self.upstream, "add", ".github", ".depot", ".husky", ".gitmodules", "tools/workflow-plan")
        self.git(self.upstream, "commit", "-m", "upstream automation")
        automation_base = self.git(self.upstream, "rev-parse", "HEAD")
        self.git(self.fork, "fetch", "upstream")
        for path, _, after in upstream_files:
            if after is None:
                self.git(self.upstream, "rm", "-q", str(path))
            else:
                (self.upstream / path).parent.mkdir(parents=True, exist_ok=True)
                (self.upstream / path).write_text(after)
                self.git(self.upstream, "add", str(path))
        tip = self.update_upstream()

        result = self.sync("--base", automation_base)
        self.assertEqual(result.returncode, 0, result.stdout + result.stderr)
        self.assertIn("Ignored upstream changes to fork automation", result.stderr)
        self.assertEqual(
            self.git(
                self.fork,
                "diff",
                "--cached",
                "--name-only",
                "--",
                ".github",
                ".depot",
                ".husky",
                ".gitmodules",
                "tools/workflow-plan",
            ),
            "",
        )
        self.assertEqual(
            self.git(
                self.fork,
                "diff",
                "--name-only",
                "--",
                ".github",
                ".depot",
                ".husky",
                ".gitmodules",
                "tools/workflow-plan",
            ),
            "",
        )
        for path, _, _ in upstream_files:
            if path in dict(fork_files):
                continue
            self.assertEqual(self.git(self.fork, "ls-files", "--", str(path)), "", str(path))
            self.assertFalse((self.fork / path).exists(), str(path))
        for path, text in fork_files:
            self.assertEqual(self.git(self.fork, "show", f":{path}"), text.strip())
            self.assertEqual((self.fork / path).read_text(), text)
        # Non-automation upstream changes still land.
        self.assertEqual(self.git(self.fork, "show", ":shared.txt"), "upstream update")
        self.assert_staged_pointer()
        self.assertIn(f"Upstream-Snapshot: {tip}", result.stdout)

        self.git(self.fork, "commit", "-m", "initial sync", "-m", f"Upstream-Snapshot: {tip}")
        (self.fork / "shared.txt").write_text("fork conflict change\n")
        self.git(self.fork, "commit", "-am", "fork shared change")

        (self.upstream / "tools/workflow-plan/tests/workflows.test.ts").write_text("test('later')\n")
        self.git(self.upstream, "rm", "-q", "tools/workflow-plan/tests/added.test.ts")
        (self.upstream / "tools/workflow-plan/tests/second-added.test.ts").write_text("test('second')\n")
        legit = self.upstream / "tools/workflow-plan-other/legit.txt"
        legit.parent.mkdir(parents=True, exist_ok=True)
        legit.write_text("import me\n")
        (self.upstream / "shared.txt").write_text("upstream conflict change\n")
        self.git(self.upstream, "add", "-A")
        self.git(self.upstream, "commit", "-m", "subsequent upstream update")
        tip2 = self.git(self.upstream, "rev-parse", "HEAD")

        result2 = self.sync()
        self.assertEqual(result2.returncode, 1, result2.stdout + result2.stderr)
        self.assertIn("Ignored upstream changes to fork automation", result2.stderr)
        self.assertEqual(self.git(self.fork, "diff", "--name-only", "--diff-filter=U"), "shared.txt")
        self.assertEqual(self.git(self.fork, "show", ":tools/workflow-plan-other/legit.txt"), "import me")
        self.assertEqual(
            self.git(
                self.fork,
                "diff",
                "--cached",
                "--name-only",
                "--",
                ".github",
                ".depot",
                ".husky",
                ".gitmodules",
                "tools/workflow-plan",
            ),
            "",
        )
        for excluded in (
            Path("tools/workflow-plan/tests/workflows.test.ts"),
            Path("tools/workflow-plan/tests/added.test.ts"),
            Path("tools/workflow-plan/tests/second-added.test.ts"),
        ):
            self.assertEqual(self.git(self.fork, "ls-files", "--", str(excluded)), "", str(excluded))
            self.assertFalse((self.fork / excluded).exists(), str(excluded))
        self.assertEqual(self.git(self.fork, "show", f":{fork_workflow_plan_readme}"), "# fork workflow-plan")
        self.assertIn(f"Upstream-Snapshot: {tip2}", result2.stdout)
