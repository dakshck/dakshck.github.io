# Adding a real note

Create `your-slug.md` here. The filename becomes `/notes/your-slug/`. Use this frontmatter:

```yaml
---
title: Your title
date: 2026-12-11
description: A short, honest description.
published: true
---
```

Write Markdown below it. Set `published: false` to keep a draft out of the site, generated JSON and production HTML. The build sanitizes Markdown and generates the note route and sitemap entry. Notes navigation appears only when there is at least one published note. This README is excluded. Do not put private notes or credentials in a public repository, even in unpublished drafts.
