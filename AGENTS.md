# Agent instructions

Read README.md, ROADMAP.md and llms.txt first; consult the relevant progress log and source before changing behavior.

- Preserve WSP V10 as the frozen general reference and Hybrid as an experimental candidate. Separate intrinsic weight improvements, inference configuration, agent assistance and rendering.
- Preserve historical evidence and protocols; append dated results rather than rewriting history. Never invent measurements or claim autonomous execution from routing results.
- Prefer small scoped commits. Do not retrain, download models, run costly benchmarks, alter frozen artifacts or merge branches without task authorization.
- Use existing npm scripts and local loopback endpoints. Keep MCP tools allowlisted, validate arguments against live schemas, restrict filesystem access to the sandbox, and require confirmation for modifications in the music client.
- Do not commit credentials, private data or large model artifacts. Local server paths require configuration. Review dependency advisories before applying fixes; do not use automatic forced upgrades.
- Update README, ROADMAP and relevant progress evidence when capabilities change. Maintain llms.txt as a concise navigation index, not duplicated documentation.
- Report checks actually performed, limitations, and unresolved risks. SMTR v0.3 is an experimental MVP, not production-ready.
