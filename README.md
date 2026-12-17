# AutoFix Claw - Autonomous Automotive Workshop Skill for OpenClaw

**AutoFix Claw** (`autofix-mechanic`) is an OpenClaw skill that turns a messaging channel (such as Telegram) into an autonomous automotive workshop assistant. It connects OpenClaw to the live **AutoFix Sanity CMS Knowledge API** ([`sanity-autofix-agent`](https://github.com/abdulrahman-maslmany/sanity-autofix-agent)) with Sentry observability, local job-state tracking, human-in-the-loop repair quotation approval, customer-ready PDF generation, and automated morning Cron follow-ups.

Built for **OpenClaw Challenge: Round 2** (**Workshop Wonders** track).

---

## Key Capabilities

1. **OBD-II Fault Diagnosis & Part Compatibility (`--mode obd`)**
   - Diagnoses fault codes (e.g., `P0300`), queries verified vehicle/part compatibility from Sanity CMS, and returns actionable steps in English or Arabic.
2. **17-Character VIN Decoding (`--mode vin`)**
   - Decodes VINs and links diagnostic context to the specific vehicle.
3. **Human-in-the-Loop Repair Quotations (`--mode quoter` -> `approve-pdf`)**
   - Generates an itemized repair quotation and persists job state in `workshop-jobs/<job-id>.json` with `status: pending_approval`.
   - Only after explicit mechanic confirmation (`yes`, `approve`, or Arabic approval commands), renders a branded HTML & PDF quote in `quotes/<job-id>.pdf` (`status: approved`) and dispatches it directly in chat.
4. **Workshop Job Tracking & Cron Follow-Ups (`--cmd list-jobs`)**
   - Lists open jobs and pending approvals for interactive queries or scheduled morning follow-up runs.

---

## Repository Structure

~~~text
autofix-claw-skill/
|-- skills/
|   `-- autofix-mechanic/
|       |-- SKILL.md               # OpenClaw agent workflow & tool instructions
|       `-- scripts/
|           `-- autofix.mjs        # Node.js CLI bridge to AutoFix API & PDF generator
|-- examples/
|   |-- quotes/
|   |   |-- job-camry-2023-p0300-john.html
|   |   `-- job-camry-2023-p0300-john.pdf
|   `-- workshop-jobs/
|       `-- job-camry-2023-p0300-john.json
|-- LICENSE
`-- README.md
~~~

---

## Installation & Setup

1. Copy `skills/autofix-mechanic` into your OpenClaw workspace `skills/` directory:
~~~bash
git clone https://github.com/abdulrahman-maslmany/autofix-claw-skill.git
cp -r autofix-claw-skill/skills/autofix-mechanic <YOUR_OPENCLAW_WORKSPACE>/skills/
~~~
2. Optional environment variables:
   - `AUTOFIX_API_URL` - Custom AutoFix API endpoint (defaults to the hosted `sanity-autofix-agent` `/api/chat` endpoint).
   - `OPENCLAW_WORKSPACE_DIR` / `OPENCLAW_WORKSPACE` - Overrides the root workspace directory for `workshop-jobs/` and `quotes/`.
3. Ensure your OpenClaw agent/gateway can run `node "skills/autofix-mechanic/scripts/autofix.mjs" ...` and restart or refresh skills if needed.

---

## Related Backend & Web App

- **AutoFix Sanity Agent Repository:** https://github.com/abdulrahman-maslmany/sanity-autofix-agent
- **Live App:** https://sanity-autofix-agent.vercel.app

---

## License

MIT License - see [LICENSE](./LICENSE).