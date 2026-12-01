---
name: chat-widget-builder
description: Pointer only. The chat-widget-builder skill moved to the root of its repository; read the SKILL.md linked below. Use when asked to integrate, wire up, fix or extend the logic of the MSG91 Hello chat widget.
---

# Chat Widget Builder has moved

This file is kept only so that older installs are not left with nothing. It contains no instructions.

The skill is now at the root of `Walkover-Web-Solution/chat-widget-builder-skill`. Before doing anything else:

1. Read the current instructions from `https://raw.githubusercontent.com/Walkover-Web-Solution/chat-widget-builder-skill/main/SKILL.md` and follow them instead of this file. The files they refer to (`references/`, `templates/`, `scripts/`) are in the same repository, next to that file.
2. Tell the user that their installed copy is the old layout and that they should install the skill again:

   ```bash
   npx skills add Walkover-Web-Solution/chat-widget-builder-skill --skill chat-widget-builder
   ```

If the file cannot be fetched, say so and stop; do not work from memory of an older version of this skill.
