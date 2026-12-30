# Vim Arena

Vim Arena is tower defense game, where you navigate, build, and defend using Vim Motions and modes.

This is the itch.io version: it runs without a server and keeps the scores on the player's device. The website version, with Google sign-in and a shared leaderboard, is on the `master` branch.

---

## Controls

### NORMAL MODE
| KEY | ACTION |
|:---|:---|
| `h j k l` | Move cursor Left, Down, Up, or Right |
| `w b e` | Jump to start/end of words |
| `0 $` | Jump to beginning or end of line |
| `v` | Enter Visual Mode to select patterns |
| `y` / `yy` | Yank (copy) current selection or line |
| `p` / `"sp` | Paste the last copy / from a register (`"sp` `"rp` `"pp` `"bp` build towers) |
| `x` / `dd` | Delete current cell or line |
| `i` / `a` | Enter Insert Mode |
| `/x` | Jump to the enemy marked `x` and hit it; also works with the word of a boss |
| `:ult` | Destroy every enemy for 20 energy |
| `:mute` | Turn the sound off or on |
| `:wq` / `:q!` | Save the score and quit / quit without saving |
| `:w` / `:e!` | After a game: save and play again / play again without saving |

### INSERT MODE
| KEY | ACTION |
|:---|:---|
| `Esc` | Return to Normal Mode |
| `Char` | Place a 1-HP wall at cursor |
| `BS` | Remove character/structure |

---

## How a Game Goes

- Enemies come in waves, with a short break after each one to build. Beating a wave gives energy.
- Every fifth wave has a boss: a word such as `segfault` that loses letters as you hurt it.
- Now and then a word turns to gold. Delete it before it fades to get 20 energy.
- Kill 3 or more enemies quickly with your own keys for a combo, which gives more energy per kill.
- The game ends when the last tower falls.

---

## Game Architecture

Vim Arena utilizes a hybrid architecture: **React 19** for modular UI overlays and **Phaser 3** for high-performance grid rendering, driven by a custom-built **Vim Engine**.

```text
src/
├── game/            # Core Engine & ECS Systems
│   ├── systems/     # Combat, AI, Economy, Walls
│   ├── vim/         # Bespoke Vim Command Parser
├── pages/           # Minimalist UI (Dashboard, Leaderboard)
├── context/         # Shared State Architecture
└── main.tsx         # System Entry
```

---

## Installation

### 1. RUN
```bash
npm install && npm run dev
```

### 2. TEST
```bash
npm test
```

### 3. PUBLISH ON ITCH.IO
```powershell
npm run build
Compress-Archive dist/* vim-arena.zip -Force
```
Upload `vim-arena.zip` to a project of the kind "HTML", tick "This file will be played in the browser", set the size to 1280 x 720 and turn on the fullscreen button.
