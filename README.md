# Active Citizen Bot

[![License: MIT](https://img.shields.io/badge/License-MIT-yellow.svg)](https://opensource.org/licenses/MIT)

Automated bot for Active Citizen platform (ag.mos.ru).

## Features

- Auto-complete polls
- Auto-rate novelties
- Auto-like news
- CAPTCHA detection
- Session persistence
- Detailed logging

## Installation (Chrome extension)

1. Open chrome://extensions/
2. Enable Developer Mode
3. Click Load unpacked
4. Select this repository folder
5. Click AG icon in extensions menu

## Usage

### Polls
1. Open https://ag.mos.ru/polls?filters=active
2. Click extension icon - Start Route
3. Bot auto-answers all questions

### Novelties
1. Open https://ag.mos.ru/novelties?filters=active
2. Click extension icon - Novelty Ratings
3. Select ratings - Submit Selected

## Node.js alternative

npm install and npm start

## Configuration

Edit config.json to customize limits and delays.

## Important

Personal participation required. CAPTCHA stops automation. Unofficial tool.

## Structure

manifest.json - Chrome extension manifest
core.js - Automation logic
panel.js - Control panel
launch.js - Service worker
popup.html - Launch window
popup.js - Popup logic
config.json - Configuration
bot.js - Node.js Puppeteer
package.json - Dependencies
LICENSE - MIT License
.gitignore - Git exclusions
README.md - Documentation

## License

MIT License - free use, modify, distribute.
