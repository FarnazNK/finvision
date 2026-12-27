"""Run FinVision's offline checks on a snapshot of the assistant sources."""

from pathlib import Path

from pants.base.build_environment import get_buildroot
from pants.engine.console import Console
from pants.engine.fs import PathGlobs
from pants.engine.goal import Goal, GoalSubsystem
from pants.engine.intrinsics import execute_process, path_globs_to_digest
from pants.engine.process import Process, ProcessCacheScope
from pants.engine.rules import collect_rules, goal_rule, implicitly


class AiEvalsSubsystem(GoalSubsystem):
    name = "ai-evals"
    help = "Run offline assistant evaluations and scripted model tests."


class AiEvals(Goal):
    subsystem_cls = AiEvalsSubsystem
    environment_behavior = Goal.EnvironmentBehavior.LOCAL_ONLY


TESTS = (
    "tests/test_privacy.py",
    "tests/test_llm_guardrails.py",
    "tests/test_cloudflare_ai.py",
    "tests/test_currency_risk_agent.py",
    "tests/test_risk_team.py",
    "tests/test_live_evals.py",
)


@goal_rule
async def ai_evals(console: Console) -> AiEvals:
    python = Path(get_buildroot()) / "ai-service/.venv/bin/python"
    if not python.is_file():
        console.print_stderr("Create ai-service/.venv and install requirements-dev.txt first.")
        return AiEvals(exit_code=1)

    sources = (
        "app/**/*.py",
        "evals/*.py",
        "evals/*cases.json",
        "tests/*.py",
    )
    digest = await path_globs_to_digest(
        PathGlobs(tuple(f"ai-service/{source}" for source in sources))
    )
    for args in (("evals.run",), ("pytest", "-q", *TESTS)):
        result = await execute_process(
            Process(
                argv=(str(python), "-m", *args),
                description=f"Run {args[0]} offline",
                input_digest=digest,
                working_directory="ai-service",
                # The local virtualenv is outside the source snapshot.
                cache_scope=ProcessCacheScope.PER_SESSION,
            ),
            **implicitly(),
        )
        console.write_stdout(result.stdout.decode())
        console.write_stderr(result.stderr.decode())
        if result.exit_code:
            return AiEvals(exit_code=result.exit_code)
    return AiEvals(exit_code=0)


def rules():
    return collect_rules()
