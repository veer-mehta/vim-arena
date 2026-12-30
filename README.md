# Vim Arena

Vim Arena is a tower defense game where you navigate, build, and defend using Vim Motions and modes.

[Live Game](https://vim-arena-five.vercel.app/)

---

## Controls

### NORMAL MODE
| KEY | ACTION |
|:---|:---|
| `h j k l` | Move cursor Left, Down, Up, or Right |
| `w b e` | Jump to start/end of words |
| `0 $` | Jump to beginning or end of line |
| `f,` then `;` / `,` | Jump to the next comma (or any other character), repeat forwards / backwards |
| `}` / `{` | Jump to the next / last empty line and hit the whole paragraph |
| `%` | Jump to the matching bracket |
| `*` / `#` | Jump to the next / last copy of the word under the cursor |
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
- Pick a file type on the dashboard with `h` and `l`, or with `:play csv`. It decides what the map looks like and which jump works best: `txt` (`w`), `csv` (`f,` `;`), `md` (`}`), `js` (`%`) or `py` (`*`).
- Every fifth wave has a boss: a word such as `lighthouse` that loses letters as you hurt it.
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
├── context/         # Sign-in State
└── main.tsx         # System Entry
```

---

## Installation

### 1. ENVIRONMENT
Set up `.env` in root:
```env
VITE_GOOGLE_CLIENT_ID=your_id
VITE_API_URL=http://localhost:3000
```
and in `server/`:
```env
MONGODB_URI=your_mongodb_uri
GOOGLE_CLIENT_ID=your_id
TRUST_PROXY=0
```

### 2. DEPLOY_SERVER
```bash
cd server && npm install && npm start
```

### 3. DEPLOY_CLIENT
```bash
npm install && npm run dev
```

### 4. TEST
```bash
npm test && npm test --prefix server
```
