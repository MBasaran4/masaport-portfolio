# MasaPort — Browser Game Platform

A modular multiplayer browser-game project by Mücahit Başaran. MasaPort brings tabletop strategy games and football management into one consistent interface, with both shared-device play and private online rooms.

> **Portfolio edition:** this independently runnable public-source candidate uses fictional football players, coaches and valuations, generic property buildings and newly generated sound effects. The live development project retains its own assets and balance data. No live deployment is connected to this repository.

## Games

| Game | What you can play |
| --- | --- |
| **Property Empire** | Property management, trading, auctions, selectable 3D-style pawns, isometric and top-down boards for 2–6 players. |
| **Auction Arena: Football Edition** | 5v5 auction and coach selection, 11v11 fantasy draft, role suitability, formations, tactical match simulation and private tournaments. |
| **101 Okey** | Local and online tile play with movable racks, melds, scoring and hidden opponent tiles. |
| **Japon Okeyi** | MasaPort's custom column-based Okey variant, local and online. |

## Screenshots

Current development interface previews, captured in local demo sessions with the portfolio’s fictional football fixtures and generic property buildings. The public source remains the independently runnable, reviewed portfolio snapshot; the newest visual changes are showcased here.

![MasaPort game hub](docs/screenshots/hub.png)

| Property Empire | Football draft |
| --- | --- |
| ![Isometric property board](docs/screenshots/property-empire.png) | ![Fantasy football draft](docs/screenshots/draft.png) |
| **5v5 match centre** | **101 Okey** |
| ![5v5 result](docs/screenshots/football-match.png) | ![101 Okey table](docs/screenshots/101-desktop.png) |
| **Japon Okeyi** | **Mobile 101 Okey** |
| ![Column-based Okey](docs/screenshots/japon-desktop.png) | ![Mobile Okey](docs/screenshots/101-mobile.png) |
| **Auction Arena entrance** | **Themed settings** |
| ![Football Edition entrance](docs/screenshots/arena-setup.png) | ![Shared game settings](docs/screenshots/settings.png) |

## Getting started

Requirements: Node.js version specified in [.node-version](.node-version), and npm. The front end is bundled locally; no external account or database is needed for ordinary game rooms.

```sh
npm ci --include=dev
npm run build
npm test
node server.mjs
```

Open [http://127.0.0.1:3000](http://127.0.0.1:3000). Online rooms use the same server with room codes; a second browser profile can join locally. Ordinary online sessions are ephemeral. Optional tournament persistence can be configured separately.

The generated HTML files and compiled JavaScript are ignored by Git and are recreated by the build.

## Architecture

```mermaid
flowchart LR
    B["Browser / self-contained HTML"] <-->|"WebSocket: commands & snapshots"| S["Node.js HTTP + WebSocket server"]
    S --> P["Property Empire rules"]
    S --> F["Football auction / tactical engine"]
    S --> O["Okey engines"]
    F --> T["Tournament state"]
    T -. optional .-> DB[("PostgreSQL / local storage")]
    TS["TypeScript + modular JavaScript"] --> BUILD["Build / bundle"] --> B
```

- `src/engine.ts`, `src/board.ts`, `src/rules.ts`: deterministic property game and economy.
- `src/auction/`: bidding, draft constraints, match simulation, tactics, authoritative online sessions and tournament persistence.
- `src/okey/`: tile rules, rack manipulation and player-specific online views.
- `server.mjs`, `match.mjs`: HTTP routing, WebSocket rooms, server-side validation and session recovery.
- `src/auction/local/vendor/`: adapted MIT-licensed football simulator, with original notice retained.
- `tests/`: rule, simulation, state, online and regression tests.

## Engineering highlights

- Server-authoritative actions and state projections, with seat-bound session tokens and reconnection.
- Budget-safe snake drafts, role-aware player profiles, position-independent roster selection and tournament fixtures.
- Deterministic, testable game rules, bounded request payloads and regression coverage.
- Responsive desktop-first interface and shared visual components.

## Verification

`npm test` runs the automated tests for this edition. The public fixture-specific tests validate synthetic players, role ranges, draft composition and generic building fallback rather than private real-player ratings or landmark files. At the local release check, all 248 automated tests and five Chrome integration packages passed. CI is configured to run build and tests on pushes and pull requests.

## Security and rights

Please read the [security policy](SECURITY.md) and [third-party notices](THIRD_PARTY_NOTICES.md). No project-wide open-source license is granted by this portfolio candidate. The vendored football simulator retains its separate MIT license.

This is a personal technical project; it is not affiliated with any football club, league, commercial football game, board-game publisher or governing body.


