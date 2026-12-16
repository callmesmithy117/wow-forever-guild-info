# WoW: Forever

Live raid roster and availability for the guild. `index.html`, `styles.css`, and `app.js` are a static site: the browser reads the Roster tab of the guild Google Sheet directly. There is no build step.

GitHub Pages can serve this repository from the `main` branch at `/`. `.nojekyll` is included so Pages publishes the files as-is.

Sign up or update a character with the form linked from the page. Times are stored in each raider’s own time zone and converted when you switch the viewer zone (Mountain Time by default).

`professions.html` is a prototype. It reads `data/professions.sample.json` (made-up characters) and is not connected to signup. See `PROFESSIONS.md` for how real profession data could be collected later.
