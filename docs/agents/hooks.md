# Hooks

[Project rules](../../CLAUDE.md) · [Roles](roles.md) · [Skills](../../SKILLS.md)

Rules in a Markdown file ask an agent to behave. Hooks make some of those rules automatic: Claude Code runs a small script before or after each action, and the script can stop it.

They are registered in [`.claude/settings.json`](../../.claude/settings.json).

| Hook | Runs | What it does |
| --- | --- | --- |
| [`protect_paths.py`](../../.claude/hooks/protect_paths.py) | Before a file edit | Blocks `.env` files, keys, certificates and `package-lock.json` |
| [`guard_bash.py`](../../.claude/hooks/guard_bash.py) | Before a shell command | Blocks the commands listed below |
| [`check_file.py`](../../.claude/hooks/check_file.py) | After a file edit | Checks Python syntax (and ruff, if installed), runs ESLint on TypeScript, and checks links in Markdown. Errors go back to the agent to fix |

[`check_docs.py`](../../.claude/hooks/check_docs.py) is the link checker that `check_file.py` uses. Run it by hand with `python3 .claude/hooks/check_docs.py`.

## Commands that are blocked

| Command | Why | Instead |
| --- | --- | --- |
| `git commit` on `main` | Work belongs on a branch | `git switch -c <branch>` |
| `git push` to `main`, `--all` or `--mirror` | Changes need review | Push one feature branch |
| `git push --force` or `+branch` | Can erase work | Add a new commit |
| `--no-verify` | Skips checks | Fix the problem |
| `gh pr merge`, or merging through `gh api` | The maintainer decides | Leave the pull request open |
| `gh pr create` without `--draft` | New work starts as a draft | Add `--draft` |
| `vercel`, `vercel deploy`, `promote`, `rollback` | The maintainer deploys | Ask |
| Reading, copying or adding `.env` files and keys | They hold secrets | Use `.env.example` |

## Limits

- **Hooks are not a sandbox.** They read the text of a command. A script or an alias can hide what it does.
- **Only Claude Code runs them.** Cursor, Codex and people do not. GitHub's rules for `main` apply to everyone.
- **They let through input they cannot read**, so a bug in a hook does not stop normal work.
- Blocking a command does not replace judgement about the rest of [AGENTS.md](../../AGENTS.md).

## Change a hook

1. Exit with status 2 and one clear sentence on stderr to block. Exit with 0 to allow.
2. Use only the Python standard library, and finish within the timeout in `settings.json`.
3. Add cases that must be blocked **and** cases that must still work to [`test_claude_setup.py`](../../ai-service/tests/test_claude_setup.py).
4. Update this page. Making a hook less strict needs the maintainer's approval.
