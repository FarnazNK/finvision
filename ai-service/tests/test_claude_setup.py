"""Tests for the Claude Code project setup in .claude/ (hooks, subagents, skills)."""
import json
import os
import re
import subprocess
import sys
from pathlib import Path

import pytest

ROOT = Path(__file__).resolve().parents[2]
CLAUDE = ROOT / ".claude"


def run_hook(name: str, event, project_dir: Path) -> subprocess.CompletedProcess:
    payload = event if isinstance(event, str) else json.dumps(event)
    return subprocess.run(
        [sys.executable, str(CLAUDE / "hooks" / name)],
        input=payload, capture_output=True, text=True, timeout=120,
        env={**os.environ, "CLAUDE_PROJECT_DIR": str(project_dir)},
    )


def edit(path) -> dict:
    return {"tool_name": "Edit", "tool_input": {"file_path": str(path)}}


def test_settings_hooks_point_at_existing_scripts():
    settings = json.loads((CLAUDE / "settings.json").read_text())
    commands = [h["command"] for groups in settings["hooks"].values()
                for group in groups for h in group["hooks"]]
    assert commands
    for command in commands:
        script = re.search(r"\.claude/hooks/[\w.-]+", command)
        assert script and (ROOT / script.group(0)).is_file(), command


def test_mcp_server_in_settings_is_registered():
    settings = json.loads((CLAUDE / "settings.json").read_text())
    servers = json.loads((ROOT / ".mcp.json").read_text())["mcpServers"]
    assert set(settings["enabledMcpjsonServers"]) <= set(servers)


@pytest.mark.parametrize("path", [
    ".env", ".env.production", "ai-service/.env", "certs/server.pem", "package-lock.json",
])
def test_protect_paths_blocks(tmp_path, path):
    result = run_hook("protect_paths.py", edit(tmp_path / path), tmp_path)
    assert result.returncode == 2
    assert "Blocked edit" in result.stderr


@pytest.mark.parametrize("path", [
    ".env.example", "package.json", "src/services/priceModel.ts", "ai-service/app/llm.py",
])
def test_protect_paths_allows(tmp_path, path):
    assert run_hook("protect_paths.py", edit(tmp_path / path), tmp_path).returncode == 0


@pytest.mark.parametrize("payload", ["not json", "[]", "{}"])
def test_hooks_never_block_on_bad_input(tmp_path, payload):
    assert run_hook("protect_paths.py", payload, tmp_path).returncode == 0
    assert run_hook("check_file.py", payload, tmp_path).returncode == 0


def test_check_file_reports_python_syntax_errors(tmp_path):
    bad = tmp_path / "bad.py"
    bad.write_text("def f(:\n    return 1\n")
    result = run_hook("check_file.py", edit(bad), tmp_path)
    assert result.returncode == 2
    assert "bad.py" in result.stderr


def test_check_file_accepts_valid_python_and_other_files(tmp_path):
    good = tmp_path / "good.py"
    good.write_text("def f():\n    return 1\n")
    assert run_hook("check_file.py", edit(good), tmp_path).returncode == 0
    notes = tmp_path / "notes.md"
    notes.write_text("# notes\n")
    assert run_hook("check_file.py", edit(notes), tmp_path).returncode == 0


@pytest.mark.skipif(not (ROOT / "node_modules" / ".bin" / "eslint").is_file(),
                    reason="frontend dependencies not installed")
def test_check_file_runs_eslint_on_typescript():
    target = ROOT / "src" / "__claude_hook_probe.ts"
    target.write_text("export const x = (y: any) => y;\n")  # violates no-explicit-any
    try:
        result = run_hook("check_file.py", edit(target), ROOT)
    finally:
        target.unlink()
    assert result.returncode == 2
    assert "no-explicit-any" in result.stderr


def frontmatter(path: Path) -> dict:
    match = re.match(r"^---\n(.*?)\n---\n", path.read_text(), re.S)
    assert match, f"{path} has no frontmatter"
    fields = dict(line.split(":", 1) for line in match.group(1).splitlines() if ":" in line)
    return {k.strip(): v.strip() for k, v in fields.items()}


@pytest.mark.parametrize("path", sorted((CLAUDE / "agents").glob("*.md")), ids=lambda p: p.stem)
def test_subagents_are_well_formed_and_have_no_edit_tools(path):
    meta = frontmatter(path)
    assert meta["name"] == path.stem
    assert len(meta["description"]) > 40
    tools = {t.strip() for t in meta["tools"].split(",")}
    assert not tools & {"Edit", "Write", "MultiEdit", "NotebookEdit"}


@pytest.mark.parametrize("path", sorted((CLAUDE / "skills").glob("*/SKILL.md")),
                         ids=lambda p: p.parent.name)
def test_skills_are_well_formed(path):
    meta = frontmatter(path)
    assert meta["name"] == path.parent.name
    assert len(meta["description"]) > 40


def test_claude_md_mentions_every_subagent_and_skill():
    text = (ROOT / "CLAUDE.md").read_text()
    for agent in (CLAUDE / "agents").glob("*.md"):
        assert f"`{agent.stem}`" in text
    for skill in (CLAUDE / "skills").glob("*/SKILL.md"):
        assert f"`{skill.parent.name}`" in text


def test_catalogs_list_every_skill_and_hook():
    skills, hooks = (ROOT / "SKILLS.md").read_text(), (ROOT / "docs/agents/hooks.md").read_text()
    for skill in (CLAUDE / "skills").glob("*/SKILL.md"):
        assert f"| {skill.parent.name} |" in skills
    for hook in (CLAUDE / "hooks").glob("*.py"):
        assert f"`{hook.name}`" in hooks


# --- Command guard ---------------------------------------------------------

@pytest.fixture
def repo(tmp_path):
    """A repository on main, with no commits."""
    subprocess.run(["git", "init", "-q", "-b", "main", str(tmp_path)], check=True)
    return tmp_path


def bash(command: str, cwd: Path) -> subprocess.CompletedProcess:
    return run_hook("guard_bash.py", {"tool_name": "Bash", "tool_input": {"command": command}, "cwd": str(cwd)}, cwd)


def on_branch(repo: Path) -> Path:
    subprocess.run(["git", "-C", str(repo), "symbolic-ref", "HEAD", "refs/heads/feature"], check=True)
    return repo


@pytest.mark.parametrize("command", [
    "git commit -m 'x'", "git push", "git push origin HEAD", "cd . && git push -u origin", "git -C . commit -am x",
])
def test_guard_blocks_work_on_main(repo, command):
    result = bash(command, repo)
    assert result.returncode == 2 and "Blocked command" in result.stderr


@pytest.mark.parametrize("command", [
    "git push origin main", "git push origin feature:main", "git push origin HEAD:refs/heads/main", "npm test && git push origin main",
    "git push origin :main", "git push --force origin feature", "git push -uf origin feature", "git push origin +feature",
    "git push --all", "git commit --no-verify -m x", "GIT_TRACE=1 git push origin main",
    "gh pr merge 5 --squash", "gh pr create --title x --body y", "gh api -X PUT repos/o/r/pulls/5/merge",
    "vercel --prod", "vercel deploy", "cat .env", "cat ai-service/.env.local", "echo A=1 >> .env", "git add .env", "cp certs/a.pem /tmp",
])
def test_guard_blocks_forbidden_commands(repo, command):
    assert bash(command, on_branch(repo)).returncode == 2, command


@pytest.mark.parametrize("command", [
    "git commit -m 'never push to main; git push origin main'", "git push", "git push -u origin feature",
    "git push --force-with-lease origin feature", "git push origin fix/main-menu", "git fetch origin main", "git diff origin/main...HEAD",
    "git merge origin/main", "gh pr create --draft --title x --body-file b.md", "gh pr view 5", "gh api repos/o/r/pulls/5",
    "cat .env.example", "ls -la .env", "git check-ignore .env", "echo .env >> .gitignore", "npm test", "vercel --version",
    "cat > notes.md <<'EOF'\ngit push origin main\nEOF\nnpm test", "echo \"unclosed",
])
def test_guard_allows_normal_commands(repo, command):
    result = bash(command, on_branch(repo))
    assert result.returncode == 0, result.stderr


def test_guard_does_not_repeat_the_command(repo):
    result = bash("TOKEN=hunter2 cat .env hunter2.pem", on_branch(repo))
    assert result.returncode == 2 and "hunter2" not in result.stderr


@pytest.mark.parametrize("payload", ["not json", "[]", "{}", '{"tool_input": {"command": 5}}', '{"tool_input": null}'])
def test_guard_never_blocks_on_bad_input(tmp_path, payload):
    assert run_hook("guard_bash.py", payload, tmp_path).returncode == 0


# --- Markdown matches the code ---------------------------------------------

def markdown_files() -> list[Path]:
    skip = {"node_modules", ".venv", "venv", "dist", ".pytest_cache"}
    return [path for path in sorted(ROOT.rglob("*.md")) if not skip & set(path.relative_to(ROOT).parts)]


def test_check_file_reports_broken_markdown_links(tmp_path):
    page = tmp_path / "page.md"
    page.write_text("# One\n[ok](#one) [web](https://example.com)\n```\n[code](gone.md)\n```\n")
    assert run_hook("check_file.py", edit(page), tmp_path).returncode == 0
    page.write_text("# One\n[a](#two) [b](gone.md)\n")
    result = run_hook("check_file.py", edit(page), tmp_path)
    assert result.returncode == 2
    assert "#two" in result.stderr and "gone.md" in result.stderr


@pytest.mark.parametrize("path", markdown_files(), ids=lambda p: str(p.relative_to(ROOT)))
def test_markdown_links_work(path):
    result = run_hook("check_file.py", edit(path), ROOT)
    assert result.returncode == 0, result.stderr


def test_docs_name_only_routes_that_exist():
    from app.main import app
    routes = set(app.openapi()["paths"])
    for path in markdown_files():
        for route in re.findall(r"(?<![\w.])/api/(?:insights|analytics|markets|system|portfolio|investment)[\w/-]*", path.read_text()):
            assert route.rstrip("/") in routes, f"{path.relative_to(ROOT)}: {route}"


def test_service_readme_lists_every_route_and_setting():
    from app.main import app
    text = (ROOT / "ai-service/README.md").read_text()
    for route in set(app.openapi()["paths"]) - {"/"}:
        assert f"`{route}`" in text, route
    code = "".join(path.read_text() for path in (ROOT / "ai-service/app").glob("*.py"))
    for name in set(re.findall(r"getenv\(\s*\"((?:FINVISION|CLOUDFLARE|FINNHUB|DATABASE)_\w+)\"", code)):
        assert f"`{name}`" in text, name


def test_docs_name_only_settings_that_exist():
    code = "".join(path.read_text() for folder in ("ai-service/app", "automation") for path in (ROOT / folder).rglob("*.py"))
    for path in markdown_files():
        for name in re.findall(r"\b(?:FINVISION|CLOUDFLARE|AUTOMATION)_[A-Z][A-Z_]*[A-Z]\b", path.read_text()):
            assert name in code, f"{path.relative_to(ROOT)}: {name}"
