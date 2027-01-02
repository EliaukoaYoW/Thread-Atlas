# Editing the timeline panel

Edit the sources here, run `npm run build:panel` from the repository root and include the generated `plugins/timeline/panel.html` with your changes. `npm run check:panel` compares the bytes without writing anything. `npm test` also checks the template slots and parses both scripts.

`markup.html` defines the document, icons, mount scope and inclusion order. Each `/* @panel filename */` line inserts a local file verbatim. The browser receives one self-contained HTML resource. The view files share the scope of a single mount, so preserve initialization order and avoid top-level imports or exports.

| File | Responsibility |
| --- | --- |
| `styles.css` | Layout, themes and motion preferences |
| `state.js` | View state, RPC helpers and summary tasks |
| `settings.js` | Settings, desktop pairing and plugin updates |
| `footer.js` | History completion hint and footer controls |
| `navigation.js` | Local and remote message location, cancellation and feedback |
| `cards.js` | Card content, history, highlighting and clipboard formats |
| `overview.js` | Topic index, overview and topic selection |
| `search.js` | Filters, results, bookmarks and in-panel scrolling |
| `render.js` | Query parsing, list rendering, input events and snapshot display |
| `refresh.js` | Snapshot refresh, polling, view initialization and state restoration |
| `app.js` | Initial mount, hot replacement and rollback |

The host checks the shell text for exact equality during a hot update. Keep `app.js` and the `timeline-shell` script boundary stable when editing the view.
