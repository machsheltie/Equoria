# Equoria agents

Each `.md` file here defines one subagent: YAML frontmatter (`name`, `description`, `tools`), then its instructions. Do not pin a `model`: whoever launches the agent chooses model and effort for the task. The `description` loads into every session and decides when the agent is used, so keep it to a sentence or two. List only the tools the agent needs.

To add one, create `<name>.md` in this folder. This README has no frontmatter and is not an agent.
