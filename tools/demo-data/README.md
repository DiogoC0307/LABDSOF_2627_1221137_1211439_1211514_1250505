# Demo data

One command that fills an empty Escala with a synthetic fire corps, so there is something to see (SCRUM-217).

**Every name is invented**: a word of the radio alphabet, then "Demo", as in *Alfa Demo* or *Kilo Demo*. No two have the same initials, so the circles of a shift differ. No real person appears, and none has a contact.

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
| This week | Published **from today on**, with every place taken. On a Tuesday morning, 8 shifts; late on a Sunday, none |
| Next week | Published, with 9 shifts and every place taken |
| The week after it | Being prepared by *Synthetic Supervisor*, **not published**: *Alfa Demo* on Tuesday, *Bravo Demo* on Friday, and **nobody yet on Sunday**. *Delta Demo* said they can't come that Sunday |

The weeks count from the day you run it, and no shift is over. Escala takes a shift of today that has started, but none on a day before: that is why this week starts today. Everything goes through the API, so the eligibility rules check it as they check a real week.

### Who is who

| Who | What they are | Their shifts in the published weeks |
|---|---|---|
| *Alfa*, *Bravo* and *Charlie Demo* | Crew members, professionals | None: they are free for the principal journey |
| *Hotel Demo*, *Kilo Demo* and *Delta Demo* | Crew chief, driver and crew member with TAS, professionals | Monday, Wednesday and Friday, 08:00 to 20:00 |
| *November Demo* | Driver, professional | Tuesday, Thursday, Saturday and Sunday, from 08:00 |
| *Foxtrot Demo* | Crew member, volunteer | Tuesday and Saturday, from 08:00 |
| *Golf Demo* | Crew member, volunteer, trainee | Thursday and Sunday, from 08:00 |
| *India Demo*, *Tango Demo* and *Echo Demo* | Crew chief, driver and crew member with TAS, volunteers | The nights of Wednesday and Saturday, 20:00 to 06:00 |

## A member who is asked if they are coming

Escala asks it 24 hours before a shift. There is a shift every day, so when the command publishes this week somebody is asked within a minute, and the command says who. When you run it again it does not say it: see who works tomorrow in the table above. Sign in as one of them, in a window as narrow as a phone: the shift is on the first page, and the question is in the bell. "I'm coming" and "I can't come" are on the shift, or inside it when you open it.

**Run the command on the day you need it.** As in a real corps, 4 hours before a shift Escala opens the place of whoever did not answer, and asks others to cover it. If Escala stays on overnight, that happens to the shift of the next morning.

## The principal journey

On http://localhost:8000. There is no password. To change user, open the circle with the initials and choose "Sign out". To see what members see, make the window as narrow as a phone.

The table quotes the app in English. If your browser is in Portuguese, the app opens in Portuguese: open the same circle and choose "English". The choice stays when you sign out.

| # | Who | Do | You see |
|---|---|---|---|
| 1 | Synthetic Supervisor | Go to the next week with the arrow | A published week, with every shift full |
| 2 | Synthetic Supervisor | Go to the week after it, and open the shift of Sunday | Who can be assigned, after the rules check every crew member: *Alfa*, *Bravo* and *Charlie Demo*. *Delta Demo* said they can't come, and 12 hours is too long for the volunteers |
| 3 | Synthetic Supervisor | "Assign" *Alfa Demo*, then "Publish schedule" and "Publish" | "Published", after the rules check the week again |
| 4 | Alfa Demo | Open the bell, then go to that week | "Schedule published", and their two shifts: Tuesday and Sunday |
| 5 | Alfa Demo | Open the shift of Tuesday, "Ask to swap", and ask *Bravo Demo*, the last one in the list | "Asked" |
| 6 | Bravo Demo | Open the bell, "Accept" | "Swap done.": they now have Tuesday, and *Alfa Demo* has Friday |
| 7 | Alfa Demo | Open the shift of Sunday, "I can't come", and confirm if it asks | The shift leaves "My Shifts" |
| 8 | Charlie Demo | Open the bell. "Can you cover a shift?": accept | "You are covering this shift." |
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
