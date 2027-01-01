# Payables agent and n8n workflow

[Back to FinVision](../README.md)

An optional, self-hosted automation. It takes a list of invoices, lets an agent investigate whether every bill can be paid, asks a person in Slack, and creates a Monday task only after they approve.

It is separate from the public site, where invoices still never leave the browser.

> **Use made-up invoices unless you have permission.** Slack and Monday receive invoice references and calculated amounts. The agent service and n8n store them too.

```mermaid
flowchart LR
    W["n8n webhook<br/>invoices"] --> A["Agent service<br/>investigates"]
    A -->|"nothing to do"| E["Stop"]
    A -->|"follow-up proposed"| S["Slack<br/>owner decides"]
    S -->|"Dismiss or no answer"| E
    S -->|"Create task"| M["Monday task"]
    M --> D["Marked delivered"]
    A & S & M -.->|"any failure"| F["Slack alert"]
```

## The agent

This is a separate agent from the one on the website. It runs a loop: it picks a check, reads the outcome and decides what to do next, for up to eight steps.

| It can | Example |
| --- | --- |
| Check the plan | Is every bill covered if payments arrive on time? |
| Test late payments, all or one at a time | Which single customer would cause a shortage? |
| Test paying one bill later | Would 14 more days on this bill fix it? |
| Test a rate rise | What if the past year's largest rise happens again? |
| Stop | More checks would not change the follow-up |

What keeps it safe ([code](../automation/agent.py), [tests](../automation/tests/test_agent.py)):

- **It picks only from a list that code builds for that step.** Any other reply is thrown away and code chooses.
- **It never sees references, amounts, currencies, dates or rates.** It sees `B1`, `R2`, "covered" and "short". A test checks this.
- **Code does the maths and writes the report.** Shared cases check that [Python](../automation/cash_flow.py) and the [browser version](../src/features/invoices/cashFlow.ts) give the same cents.
- **It cannot skip the basic checks**, and it cannot pay, email or change anything.
- **It works without AI.** If the model is off or fails, code finishes. Each step says who chose it.

## The workflow

![The payables workflow in n8n](screenshots/n8n-payables.png)

### Trigger

A webhook that needs a key, or a manual button with made-up invoices.

### Named owner

`AUTOMATION_OWNER`, named in every Slack message. The service will not start without one.

### Scoped permissions

It can read rates, post to one Slack channel and create items on one Monday board. It cannot pay, email or change a bill.

### Human approval gate

Always, before Monday. No answer in 24 hours means nothing is created.

### Failure alerts

Slack names the failed step, without invoice details. Send the same invoices again to continue from the last saved state.

### Repeats and history

The same invoices return the same review, so a delivered or dismissed one is not acted on again. `GET /reviews/<id>/history` shows what happened.

## Set it up

You need Python 3.11+, n8n (tested with 1.123.112), a Slack bot with `chat:write` that is in your channel, and a Monday API token.

1. Start the agent from the repository root:

   ```bash
   pip install -r ai-service/requirements.txt
   export AUTOMATION_API_KEY="$(openssl rand -hex 32)"   # keep this for step 3
   export AUTOMATION_OWNER="Your name"
   uvicorn --factory automation.server:create_app --port 8100
   ```

2. In n8n, import [failure-alert.json](../automation/n8n/failure-alert.json) and [payables-review.json](../automation/n8n/payables-review.json).
3. Create the credentials the nodes ask for. "FinVision agent key" is a header named `Authorization` with the value `Bearer <AUTOMATION_API_KEY>`. "Webhook key" is a header such as `X-Key` with a different random value.
4. Fill in the **Settings** node in both workflows. If n8n runs in Docker, `localhost` is the container, so change `agentUrl`.
5. In the payables workflow's settings, choose **FinVision failure alert** as the error workflow. Then activate it.
6. Try it: open the payables workflow, choose **Try it with examples** and click **Execute workflow**. Each click makes a new set of made-up invoices, so you can repeat it. To start it from another app or a terminal instead:

   ```bash
   curl -X POST https://<your-n8n>/webhook/payables-review -H "X-Key: <webhook key>" \
     -H "Content-Type: application/json" -d @fixtures/payables_example.json
   ```

The Slack buttons open your n8n address, so set `WEBHOOK_URL` in n8n to one the owner can reach.

### Turn on a model

| `AUTOMATION_MODEL_PROVIDER` | Cost | Needs |
| --- | --- | --- |
| `none` (default) | Free | Nothing; code chooses every step |
| `cloudflare` | Free allowance, shared with the site if you use the same account | The site's `CLOUDFLARE_*` settings |
| `anthropic` | **Paid** | `ANTHROPIC_API_KEY`; optional `AUTOMATION_CLAUDE_MODEL` |

A review makes at most seven model calls.

## Limits

- **Anyone who can open the approval link can approve.** Use a private channel. The history records "slack", not who clicked.
- If Monday creates a task but its reply is lost, sending the invoices again can create a second one.
- Reviews are kept in a local SQLite file (`AUTOMATION_DB`) until you delete it.
- Tested in real n8n against stand-ins for Slack and Monday, and with scripted model replies. Not yet run with live Slack, Monday or model accounts.
