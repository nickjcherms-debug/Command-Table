"""Exercise the production sync command on a small upstream history."""

import os
import shutil
import subprocess
import tempfile
import unittest
from pathlib import Path

SCRIPTS = Path(__file__).resolve().parent
OLD = "client/src/pages/"
MTG = "client/src/games/mtg/routes/"
PLATFORM = "client/src/platform/routes/"


class PhaseSyncTest(unittest.TestCase):
    def setUp(self):
        self.directory = tempfile.TemporaryDirectory()
        self.addCleanup(self.directory.cleanup)
        self.repo = Path(self.directory.name)
        self.git("init", "-q", "-b", "main")
        self.git("config", "user.name", "Sync Test")
        self.git("config", "user.email", "sync@example.test")

    def git(self, *args):
        return subprocess.check_output(["git", *args], cwd=self.repo, text=True).strip()

    def write(self, path, text):
        target = self.repo / path
        target.parent.mkdir(parents=True, exist_ok=True)
        target.write_text(text)

    def read(self, path):
        return (self.repo / path).read_text()

    def commit(self, message):
        self.git("add", "-A")
        self.git("commit", "-qm", message)
        return self.git("rev-parse", "HEAD")

    def run_sync(self, head):
        return subprocess.run(
            ["bash", "scripts/upstream-sync.sh", head],
            cwd=self.repo,
            env={**os.environ, "SYNC_SUMMARY": str(self.repo / ".git" / "summary")},
            capture_output=True,
            text=True,
        )

    def test_moves_modifications_additions_deletions_and_new_imports(self):
        self.write(OLD + "GamePage.tsx", 'import "../shared";\nexport const value = 1;\nexport const alpha = 1;\nexport const beta = 2;\nexport const gamma = 3;\n')
        self.write(OLD + "Retired.tsx", "export {};\n")
        self.write("client/src/App.tsx", 'import "./pages/GamePage";\n')
        base = self.commit("upstream base")
        self.write(OLD + "GamePage.tsx", 'import "../shared";\nexport const value = 2;\nexport const alpha = 1;\nexport const beta = 2;\nexport const gamma = 3;\n')
        self.write(OLD + "NewPage.tsx", 'import "./GamePage";\nimport "../shared";\n')
        self.write(OLD + "HubPage.tsx", "export {};\n")
        self.write("client/src/App.tsx", 'import "./pages/GamePage";\nimport "./pages/NewPage";\nimport "./pages/HubPage";\n')
        (self.repo / (OLD + "Retired.tsx")).unlink()
        head = self.commit("upstream update")
        self.git("switch", "-q", "-c", "fork", base)

        self.write(MTG + "GamePage.tsx", 'import "../../../shared";\nexport const value = 1;\nexport const alpha = 1;\nexport const beta = 2;\nexport const gamma = 3;\n\n// Local detail\n')
        self.write(MTG + "Retired.tsx", "export {};\n")
        shutil.rmtree(self.repo / OLD)
        self.write("client/src/App.tsx", 'import "./games/mtg/routes/GamePage";\n')
        self.write(".upstream-sync", base + "\n")
        self.write("scripts/protocol-versions.mjs", "")
        for name in ("phase-source-layout.py", "upstream-sync.sh", "commandtable-rebrand.sh"):
            shutil.copy(SCRIPTS / name, self.repo / "scripts" / name)
        self.commit("fork layout")

        result = self.run_sync(head)
        self.assertEqual(result.returncode, 0, result.stderr + result.stdout)
        self.assertIn("const value = 2", self.read(MTG + "GamePage.tsx"))
        self.assertIn("// Local detail", self.read(MTG + "GamePage.tsx"))
        self.assertEqual(self.read(MTG + "NewPage.tsx"), 'import "./GamePage";\nimport "../../../shared";\n')
        self.assertTrue((self.repo / (PLATFORM + "HubPage.tsx")).exists())
        self.assertIn("./platform/routes/HubPage", self.read("client/src/App.tsx"))
        self.assertIn("./games/mtg/routes/NewPage", self.read("client/src/App.tsx"))
        self.assertFalse((self.repo / (MTG + "Retired.tsx")).exists())
        self.assertFalse((self.repo / OLD).exists())
        self.assertEqual(self.read(".upstream-sync").strip(), head)


if __name__ == "__main__":
    unittest.main()
