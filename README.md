# turn-timer

A band above the prompt that times every prompt you send to Claude Code. The timer starts when you
submit a prompt and stops when Claude finishes its turn. While it runs the band shows a live clock
and the prompt's first words; afterwards it shows the final time, whether the turn finished,
was interrupted or hit an error, and a toggleable history of the last five prompts with durations.

## Commands

- `/timer` show or hide the band (`/timer on`, `/timer off`); remembered across sessions
- `/timer notify` turn the finish notification on or off (sent for turns of 10 s or more)
- `/timer clear` clear this session's history

## Install

At the prompt of a Claude Code terminal session:

```
/plugin install turn-timer --marketplace RIgen9-ui/command-timer
```

Answer `y` to add the marketplace, then pick a scope (user installs it for every session).

From a shell:

```
claude plugin install turn-timer --marketplace RIgen9-ui/command-timer
```

In the desktop app, where `/plugin` does not run: click + next to the prompt box, then Plugins,
Add marketplace with `RIgen9-ui/command-timer`, then Add plugin.

