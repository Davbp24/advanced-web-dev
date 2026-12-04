# webdevadv

An Electron application with React

## Signing in

There is one manager account. On a new install, sign in with:

- **Username:** `admin`
- **Password:** `123`

The sign-in screen shows these until they're changed. After signing in, the main menu asks you to change the password every time you open it, until you do (**Account**, top right). You can change the username in the same form. New passwords need at least 8 characters.

The sign-in is saved in the app's database (`managerCredentialTable` in `MovieTheater.db`). Only a scrambled hash of the password is stored, never the password itself.

**Forgot it?** Click **Forgot password?** on the sign-in screen. This puts the username and password back to `admin` / `123`. Schedules and employees aren't touched.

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
