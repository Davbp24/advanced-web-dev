# webdevadv

An Electron application with React

## Recommended IDE Setup

- [VSCode](https://code.visualstudio.com/) + [ESLint](https://marketplace.visualstudio.com/items?itemName=dbaeumer.vscode-eslint) + [Prettier](https://marketplace.visualstudio.com/items?itemName=esbenp.prettier-vscode)

## Project Setup

### Install

```bash
$ npm install
```

### Development

```bash
$ npm run dev
```

### Build

```bash
# For windows
$ npm run build:win

# For macOS
$ npm run build:mac

# For Linux
$ npm run build:linux
```

## App icon

The movie theater icon is drawn in `build/icon-source/icon.svg`. To change it:

1. Edit `build/icon-source/icon.svg`.
2. Run `npm run icons`. It rebuilds the 4 icon files from the drawing:
   - `build/icon.icns` (Mac)
   - `build/icon.ico` (Windows)
   - `build/icon.png` (Linux)
   - `resources/icon.png` (window and dev icon)
3. Commit the drawing and all 4 files.

The installer builds on GitHub check the icon automatically (`scripts/check-icon.mjs`) and fail if an app still has Electron's default icon.

If a Mac still shows the old icon after installing, that's the Mac's icon cache: run `killall Dock` or reinstall the app.
