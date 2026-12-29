# desktop

The window and the frame every screen sits in.

## Adding a screen

1. Write `screen_<name>.blood`: the screen's state struct, its `<Name>Msg` enum and `<name>_draw`,
   plus `<name>_update` and `<name>_done` (how its commands went) if it has messages. Keep fixed
   choices (step, busy, dialog) as enums. Private function names are shared by the whole package, so
   make them specific.
2. In `screens.blood`, add a `ScreenState` variant and, if it has messages, a `ScreenMsg` variant.
3. In the same file give it an arm in `ScreenState.start` (which route opens it), `draw_screen`,
   `update_screen` and `screen_done`. The last two take the state out, change it and put it back:
   Blood cannot change an enum's payload in place.
4. Only if it has them, add arms to `screen_reads` (what it needs while shown), `screen_focus` (the
   field the keyboard starts in), `screen_dialog` and `draw_overlay` (the dialog that is up).

The state is made on arrival and gone on leaving. A screen asks for work through `Turn`: `run`,
`request`, `go`, `toast` and `in_a_second`. Routes are in `route.blood`; a settings section also needs
an icon in `section_icon` in `view.blood`.

A field's id is `kit.field_id(base.child(key).child("control"))`. A wrong id focuses nothing and says
nothing, so try it.

## Data

Drawing and `update` never touch SQLite, the network or the keyring. `update` queues jobs, and four
forked lanes run them: reads, writes, network and the Google sign-in wait (`lanes.blood`,
`lane_net.blood`). Each answers with a
message and one byte on a socket the window watches.

- A read is a `Read` in `data.blood`, its `tags`, an `Answer`, and a branch in `read_lane`. The answer
  is asked for again when a tag changes, and dropped if the screen was left first.
- A write is a `Command` in `data.blood` with `invalidates`, and a branch in `run_command`.
- A timer message does not redraw the window by itself. Set `Model.stale` when handling one.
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

With `STORE_STUB` no browser opens for Google. Finish the sign-in by calling the address the app
listens on (find the port with `ss -ltnp`): `curl "http://127.0.0.1:<port>/callback?code=abc"`.

`browser.blood` opens the browser itself because `platform.Browser.Live` cannot be reached from a
worker (`platform.WinPlatformSys` is not `shareable`). Delete it once it can.
