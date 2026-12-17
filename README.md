# Monit Sharma - Portfolio

This repository contains the source code for my personal academic portfolio website.

## Tech Stack
- **Jekyll**: Static site generator.
- **Liquid**: Templating language.
- **SCSS**: Styling.

## Structure
- `_data/`: Contains content for Profile, Experience, Publications, etc.
- `_layouts/`: Page templates.
- `_includes/`: Shared navigation, footer, and publication rows.
- `assets/css/`: Custom styles.
- `index.html`: Brief introduction and recent updates.
- `research.html`, `projects.html`, `writing.html`, `about.html`: Focused pages.
- `work/`: Detailed project pages with methods, results, and figures.

## Running Locally
```bash
bundle install
bundle exec jekyll serve
```

## Updating publications

Edit `_data/publications.yml` to add or update a paper. The Research page reuses
the original publication rows, journal/conference/preprint badges, and link pills.
All papers are shown initially; category filters are powered by `rd-home.js`.

Use `category: journal`, `conference`, or `preprint`; `order` sets the display
order within a category. Each paper has a title, year, meta line, description
list (Markdown emphasis is supported), optional venue and selected flag, and
links with `text` and `url`. Keep all publication links in the YAML.

Run `bundle exec jekyll serve` and open `http://localhost:4000/portfolio/`.
Jekyll rebuilds when the YAML changes; refresh the browser to see the update.
Serve the Jekyll output, since the source home page now contains Liquid templates.

Projects are listed from `_data/projects.yml` and link to their individual pages
under `work/`. Writing draws from `_data/essays.yml` and `_data/blogs.yml`.

Essays are read at `/writing/<slug>/`. The pages in `essays/` are generated from the
Markdown in the MonitSharma.github.io repository (`content/writing/posts/`): run
`npm run build:writing` there with this repo checked out beside it (or set
`PORTFOLIO_DIR`), then commit the regenerated `essays/` here. Do not edit them by hand.
The old `monitsharma.github.io/writing/<slug>/` pages redirect here.

Each project has its own composition in `_includes/project-pages/<slug>.html`.
The `project` layout supplies only metadata, site navigation, and Previous/Next
links. Add a matching include when creating a project. Choose the structure,
typography, palette, and evidence placement for that specific work: a hackathon
should read as a competition entry, a tool as software, and an experiment as
research. Do not impose a common question, takeaways, glossary, or section order
on every project. Shared evidence primitives (figures, tables, source links,
technical disclosures) live in `_includes/project-blocks/`; project-specific
styles live in `assets/css/project-personalities.css` and support both themes
and narrow screens. QHack's event results are in `_data/qhack.yml` and its synthesis results in `_data/qhack_synthesis.yml`.

Project cards are ordered by `updated_at`, newest first. Set this field when adding
a project, and advance it when its content, results, or figures change, for example
`updated_at: "2026-10-20T10:00:00+08:00"`. Use the same timestamp format and timezone
throughout. Projects with equal timestamps retain their order in the data file.
Project numbering and Previous/Next links follow the same order as the cards.

The shared editorial layout keeps the existing palette and local fonts from
`redesign.css`; `editorial.css` supplies page framing; the original design system styles the
publication rows, project cards, timelines, and interactive Bloch sphere. Existing
home-page anchors redirect to their corresponding pages.

For a local preview without changing the tracked `_site/` files, use
`bundle exec jekyll serve --host 127.0.0.1 --destination /private/tmp/monit-portfolio-preview --disable-disk-cache`.
