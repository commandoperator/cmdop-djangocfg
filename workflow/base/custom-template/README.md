# <Project> custom workflow

What is true only for this project. The base (`../base/`) and the shared rules
(the folders `../practice.lock` names under `kinds`) are read-only; a change
they need goes upstream.

| Topic | Write here |
|---|---|
| Hosts and paths | build host, checkout path, dev container name, ports |
| Previews | exposure names and who opens them |
| Brand and art | where the art direction lives; generated graphics |
| Design guides | where the project's guides live |
| Data | API sources, fixtures, what is mocked and the API asks |
| Host route | how agents reach the build host: CMDOP machine tools first, SSH as the named fallback |
| Gates | the exact commands for type-check, tests, story suite, `make practice-check` |
| Update | `make update` (from `Makefile.practice`): takes a framework release in one command |
| Release | the project's release and deploy steps, and who runs them |
| Framework | which project takes a framework release first; open merge requests and their local workarounds |
| Monitors | production logs, SEO, scheduled runs |

Keep it short and current; the base's design-guides page applies to this
file too.
