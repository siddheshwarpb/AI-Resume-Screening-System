# Design System: Obsidian Glass (`web/DESIGN.md`)

## 1. Visual Philosophy

- **Dark-first landing showcase (`/`, `/responsible-ai`, `/docs`, `/privacy`, `/terms`):** Pure obsidian canvas (`#050505`), layered dark glass surfaces (`#0C0C0E`, `#131316`), hairline `rgba(255, 255, 255, 0.08)` borders, subtle top-edge inner sheen (`inset 0 1px 0 rgba(255,255,255,0.06)`), deterministic rasterized halftone backdrops (`halftone-plume.webp`, `halftone-arc.webp`), and restraint across interactive surfaces.
- **Recruiter workspace (`/app/*`):** Obsidian dark default with a full light theme (`data-theme="light"`) toggleable via the top bar or `/app/settings` (`dark`, `light`, `system`). Zero decorative textures or heavy glass blur behind tables, forms, or PII.
- **The one memorable centerpiece:** `EvidenceStrip` — a five-signal horizontal contribution bar (`Skills`, `Semantic similarity`, `Keyword overlap`, `Experience`, `Education`) paired with verbatim highlighted resume quotes (`"No supporting text found"` fallback when absent).

---

## 2. Color Tokens & Verified WCAG 2.2 AA Contrast Ratios

Contrast measured with relative luminance (`sRGB` gamma-corrected): AA requires **>= 4.5:1** for body text and **>= 3.0:1** for UI components/graphics.

### Dark Theme (`data-theme="dark"`, canvas `#050505`, surface-1 `#0C0C0E`)

| Token              | Value     | vs Canvas (`#050505`) | vs Surface-1 (`#0C0C0E`) | Usage                                         |
| :----------------- | :-------- | :-------------------: | :----------------------: | :-------------------------------------------- |
| `--ink`            | `#F5F5F6` |       `18.71:1`       |        `17.94:1`         | Primary text & headline bright stop           |
| `--ink-muted`      | `#A3A3AD` |       `8.15:1`        |         `7.82:1`         | Secondary copy, captions                      |
| `--ink-faint`      | `#8E8E98` |       `6.28:1`        |         `6.02:1`         | Subdued headline gradient stop & placeholders |
| `--accent`         | `#FF7A1A` |       `7.81:1`        |         `7.49:1`         | Primary CTA, focus rings (`2px`), highlights  |
| `--accent-ink`     | `#1A0C02` |           —           |  `7.34:1` on `--accent`  | Primary CTA button text                       |
| `--tier-strong`    | `#3FBF7F` |       `8.71:1`        |         `8.35:1`         | `Strong Match` tier badge + `Blind ON`        |
| `--tier-potential` | `#5AA9F0` |       `8.12:1`        |         `7.79:1`         | `Potential Match` tier badge                  |
| `--tier-low`       | `#8B95A3` |       `6.72:1`        |         `6.45:1`         | `Low Match` tier badge                        |
| `--tier-review`    | `#A78BFA` |       `7.49:1`        |         `7.18:1`         | `Disqualified / Review` tier badge            |
| `--danger`         | `#F0605D` |       `6.34:1`        |         `6.08:1`         | Errors, destructive delete actions            |
| `--sig-skills`     | `#FF7A1A` |       `7.81:1`        |         `7.49:1`         | EvidenceStrip: Skills                         |
| `--sig-semantic`   | `#5AA9F0` |       `8.12:1`        |         `7.79:1`         | EvidenceStrip: Semantic similarity            |
| `--sig-lexical`    | `#34C3B3` |       `9.32:1`        |         `8.94:1`         | EvidenceStrip: Keyword overlap                |
| `--sig-experience` | `#C9B8F7` |       `11.34:1`       |        `10.87:1`         | EvidenceStrip: Experience                     |
| `--sig-education`  | `#E8E2D0` |       `15.74:1`       |        `15.09:1`         | EvidenceStrip: Education                      |

### Light Theme (`data-theme="light"`, canvas `#F6F7F9`, surface-1 `#FFFFFF`)

| Token              | Value                                                 | vs Canvas (`#F6F7F9`) | vs Surface-1 (`#FFFFFF`) | Usage                          |
| :----------------- | :---------------------------------------------------- | :-------------------: | :----------------------: | :----------------------------- |
| `--ink`            | `#14161A`                                             |       `16.90:1`       |        `18.11:1`         | Primary text                   |
| `--ink-muted`      | `#555C68`                                             |       `6.29:1`        |         `6.74:1`         | Secondary copy                 |
| `--ink-faint`      | `#6B7280`                                             |       `4.51:1`        |         `4.83:1`         | Subdued helper text            |
| `--accent`         | `#C2410C`                                             |       `4.83:1`        |         `5.18:1`         | Primary interactive accent     |
| `--accent-ink`     | `#FFFFFF`                                             |           —           |  `5.18:1` on `--accent`  | Primary CTA text               |
| `--tier-strong`    | `#1B7F4B`                                             |       `4.68:1`        |         `5.02:1`         | `Strong Match`                 |
| `--tier-potential` | `#1D63B8`                                             |       `5.55:1`        |         `5.95:1`         | `Potential Match`              |
| `--tier-low`       | `#5B6776`                                             |       `5.37:1`        |         `5.76:1`         | `Low Match`                    |
| `--tier-review`    | `#6D4AB0`                                             |       `6.02:1`        |         `6.45:1`         | `Disqualified / Review`        |
| `--danger`         | `#B42318`                                             |       `6.13:1`        |         `6.57:1`         | Errors & delete buttons        |
| `--sig-*` (all 5)  | `#C2410C`, `#1D63B8`, `#0E766E`, `#6D4AB0`, `#6B5B2E` |    `4.83`–`6.20:1`    |     `5.18`–`6.64:1`      | Light-theme EvidenceStrip bars |

_Note on `.gradient-headline`:_ spans `#F5F5F6` (`18.71:1`) to `#8E8E98` (`6.28:1`) in dark mode, with `@media (forced-colors: active)` overriding gradient clip cleanly to `CanvasText`.

---

## 3. Typography & Radii

- **Fonts:** `Manrope` (display/headings), `IBM Plex Sans` (UI/body), `IBM Plex Mono` (`curl` snippets only).
- **Numbers & Rankings:** `.tabular-nums` (`font-variant-numeric: tabular-nums`) enforced on scores, experience years, percentages, and deltas.
- **Role-differentiated Radii:** `999px` (nav pills & primary buttons), `28px` (Bento cards), `24px` (product windows), `14px` (panels & tiles), `10px` (inputs, selects, small frames).

---

## 4. Motion Governance

- Root wrapped in `<MotionConfig reducedMotion>` + `<LazyMotion features={domAnimation} strict>`.
- Marketing `FloatingNav` and `/app/settings` share a global **`Pause animations` / `Reduce motion`** control.
- **Blur budget:** at most 3 simultaneous `.glass-blur` elements (`FloatingNav`, active `Drawer`/`Dialog`, `Toast`), automatically falling back to solid `var(--surface-1)` under `@media (prefers-reduced-transparency: reduce)` and `@media (forced-colors: active)`.
- **Blind reveal invariant:** toggling Blind Mode off applies zero transition or reveal animation to personal identifiers (`full_name`, contact fields, filename).
