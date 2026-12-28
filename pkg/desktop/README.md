# desktop

The window and the frame every screen sits in.

## Adding a screen

1. Write `screen_<name>.blood` with a `pub fn <name>_screen() -> Screen`.
2. Add one line to `screen_for` in `screens.blood`.

A `Screen` is six functions (`screen.blood`): `draw`, `on` (its own messages), `done` (how its
commands went), `reads` (what it needs while shown), `dialog` and `overlay` (the dialog that is up,
drawn over the whole window). Use `no_on`, `no_done`, `no_reads`, `no_dialog`, `no_overlay` for what
a screen lacks. A screen keeps its own state as JSON in `Turn.local`; it is gone when the route
changes. Routes are in `route.blood`.

## Data

Drawing and `update` never touch SQLite, the network or the keyring. `update` queues jobs, and three
forked lanes run them: reads, writes, network (`lanes.blood`, `lane_net.blood`). Each answers with a
message and one byte on a socket the window watches.

- A read is a `Read` in `data.blood`, its `tags`, an `Answer`, and a branch in `read_lane`. The answer
  is asked for again when a tag changes, and dropped if the screen was left first.
- A write is a `Command` in `data.blood` with `invalidates`, and a branch in `run_command`.
- Sync plugs in as one more fork that posts `Msg.Changed(tags)`.
- A package with tables adds its schema to `migrations` in `main.blood`.

## Running

| Variable | Meaning |
| --- | --- |
| `STORE_STUB` | Answer sign-in from memory, no server. |
| `STORE_DATA_DIR` | Keep data and logs here. |
| `STORE_AUTH_URL` | The accounts server. |
| `STORE_FONTS` | The bundled fonts, normally `pkg/kit/fonts`. |
| `STORE_TIMING` | Print the time to the first frame. |
