# Demo data

One command that fills an empty Escala with a synthetic fire corps, so there is something to see (SCRUM-217).

**Every name is invented and starts with "Demo"**: *Demo Chief A*, *Demo Driver B*, *Demo Member C*. No real person appears, and none has a contact.

## Run it

You need Escala running with Docker Compose (see [How to run](../../README.md#how-to-run)), and nothing else. When http://localhost:8000 opens, run this in another terminal, from the root of the repository:

```bash
docker compose -f tools/demo-data/compose.yaml run --rm demo-data
```

If Docker answers "No such container: escala-web-1", Escala is not running, or runs under another project name: then set `ESCALA_WEB_CONTAINER` to the name that `docker compose ps` shows for `web`.

It takes a few seconds, and says what it did. You now have:

| What | Which |
|---|---|
| 12 members | 2 crew chiefs, 3 drivers with a class C licence and 7 crew members. 7 are professionals and 5 are volunteers. Five hold a TAS |
| Next week | Published, with 9 shifts and every place taken |
| The week after it | Being prepared by *Synthetic Supervisor*, **not published**: *Demo Member A* on Tuesday, *Demo Member B* on Friday, and **nobody yet on Sunday**. *Demo Member D* said they can't come that Sunday |

The weeks count from the day you run it, so no shift is in the past. Everything goes through the API, so the eligibility rules check it as they check a real week.

## The principal journey

On http://localhost:8000. There is no password. To change user, open the circle with the initials and choose "Sign out". To see what members see, make the window as narrow as a phone.

| # | Who | Do | You see |
|---|---|---|---|
| 1 | Synthetic Supervisor | Go to the next week with the arrow | A published week, with every shift full |
| 2 | Synthetic Supervisor | Go to the week after it, and open the shift of Sunday | Who can be assigned, after the rules check every crew member: *Demo Member A*, *B* and *C*. *Demo Member D* said they can't come, and 12 hours is too long for the volunteers |
| 3 | Synthetic Supervisor | "Assign" *Demo Member A*, then "Publish schedule" and "Publish" | "Published", after the rules check the week again |
| 4 | Demo Member A | Open the bell, then go to that week | "Schedule published", and their two shifts: Tuesday and Sunday |
| 5 | Demo Member A | Open the shift of Tuesday, "Ask to swap", and ask *Demo Member B*, the last one in the list | "Asked." |
| 6 | Demo Member B | Open the bell, "Accept" | "Swap done.": they now have Tuesday, and *Demo Member A* has Friday |
| 7 | Demo Member A | Open the shift of Sunday, "I can't come" | The shift leaves "My Shifts" |
| 8 | Demo Member C | Open the bell. "Can you cover a shift?", "Accept" | "You are covering this shift." |
| 9 | Synthetic Supervisor | Open the bell | "Shift covered" |

## Run it again

It only adds what is missing. Right after the first run it adds nothing. If you published the prepared week, it prepares another one, so you can repeat the journey. It never writes to a week that has a shift or a draft.

To start from zero, `docker compose down -v` deletes **everything** in your local Escala. Then start it and run the command again.

## Only on this computer

With any other address it stops before it sends anything. To fill another environment, agree it first with whoever runs it, and name its host on purpose with `--allow-host <host>`. It can't tell when an address on this computer is a tunnel to another one (`kubectl port-forward`, `ssh -L`): close those first.

With Node.js 22 or later you can also run it without a container:

```bash
node tools/demo-data/fill.mjs                          # http://localhost:8000
node tools/demo-data/fill.mjs http://localhost:9000    # if you changed WEB_PORT
node --test tools/demo-data/fill.test.mjs              # its tests (by hand, not in CI)
```
