# Emily Nail Bar desktop app

A small Electron wrapper around the website. It opens straight to the staff
area (bookings, profile editing), remembers its window size, opens outside
links in your browser, and shows an offline screen when there's no internet.

```bash
cd desktop
npm install
npm start            # run it
npm run dist:mac     # build a .dmg (unsigned until the Apple account is set up)
npm run dist:win     # build a Windows installer
```

Change the website address in `config.json` (or run with `EMILY_URL=http://localhost:3000 npm start`).
