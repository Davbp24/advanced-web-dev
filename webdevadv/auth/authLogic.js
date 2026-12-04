// The manager's sign-in: one account that starts as admin / 123.
//
// The saved sign-in lives in one database row (managerCredentialTable). While
// that row is empty, the defaults below work and the app asks the manager to
// change them. The password is never saved as typed: only a scrypt hash and
// its salt are stored, so it can't be read back from the database.
//
// Kept apart from Electron and the database so it can be tested with a fake
// store. store = { get() -> row or null, save(row), clear() }
import { randomBytes, scrypt, timingSafeEqual } from 'crypto'
import { promisify } from 'util'

const scryptAsync = promisify(scrypt)

export const DEFAULT_USERNAME = 'admin'
export const DEFAULT_PASSWORD = '123'

const KEY_LENGTH = 64
const MIN_PASSWORD_LENGTH = 8
const MAX_USERNAME_LENGTH = 32
const HEX = /^[0-9a-f]+$/i

export const ERRORS = {
  badSignIn: 'Username or password is incorrect.',
  notSignedIn: 'Please sign in first.',
  wrongCurrent: 'Current password is incorrect.',
  username: `Username must be 1–${MAX_USERNAME_LENGTH} characters.`,
  needNewPassword: 'Choose a new password to replace the default.',
  tooShort: `New password must be at least ${MIN_PASSWORD_LENGTH} characters.`,
  isDefault: "New password can't be the default password.",
  sameAsCurrent: 'New password must be different from the current one.',
  mismatch: "New passwords don't match.",
  nothingToChange: 'Nothing to change.'
}

// Returns { salt, hash } as hex. A new random salt is made unless one is given.
export async function hashPassword(password, salt = randomBytes(16).toString('hex')) {
  const key = await scryptAsync(String(password), salt, KEY_LENGTH)
  return { salt, hash: key.toString('hex') }
}

// True if password matches the saved salt + hash.
export async function verifyPassword(password, salt, hash) {
  const expected = Buffer.from(hash, 'hex')
  const { hash: actualHex } = await hashPassword(password, salt)
  const actual = Buffer.from(actualHex, 'hex')
  return expected.length === actual.length && timingSafeEqual(expected, actual)
}

// The saved row, or null if there isn't one or it can't be used.
// An unusable row counts as "still default" so the manager is never locked out.
function readSaved(store) {
  let row
  try {
    row = store.get()
  } catch {
    return null
  }
  if (!row || typeof row.username !== 'string' || !row.username) return null
  if (typeof row.salt !== 'string' || !HEX.test(row.salt)) return null
  if (typeof row.password_hash !== 'string' || !HEX.test(row.password_hash)) return null
  if (row.password_hash.length !== KEY_LENGTH * 2) return null
  return row
}

export function createAuth({ store }) {
  // Signed in for this run of the app only. Closing the app signs out.
  let signedIn = false

  // Checks a username + password against the saved sign-in, or the defaults if none.
  async function matches(username, password) {
    const saved = readSaved(store)
    if (!saved) return username === DEFAULT_USERNAME && password === DEFAULT_PASSWORD
    if (username !== saved.username) return false
    return verifyPassword(password, saved.salt, saved.password_hash)
  }

  async function currentPasswordIs(password) {
    const saved = readSaved(store)
    if (!saved) return password === DEFAULT_PASSWORD
    return verifyPassword(password, saved.salt, saved.password_hash)
  }

  return {
    // { signedIn, isDefault, username, defaultUsername?, defaultPassword? }
    // The defaults are only sent while they're still the sign-in.
    status() {
      const saved = readSaved(store)
      const result = {
        signedIn,
        isDefault: !saved,
        username: saved ? saved.username : DEFAULT_USERNAME
      }
      if (!saved) {
        result.defaultUsername = DEFAULT_USERNAME
        result.defaultPassword = DEFAULT_PASSWORD
      }
      return result
    },

    // Throws ERRORS.badSignIn for a wrong username or password (same message for both).
    async signIn(username, password) {
      if (typeof username !== 'string' || typeof password !== 'string') {
        throw new Error(ERRORS.badSignIn)
      }
      if (!(await matches(username, password))) throw new Error(ERRORS.badSignIn)
      signedIn = true
    },

    signOut() {
      signedIn = false
    },

    // Changes the username and/or password. Checks run in the order of
    // contracts/auth-ipc.md and the first failure is thrown. Nothing is
    // saved unless every check passes. Returns { username }.
    async changeCredentials({ username, currentPassword, newPassword, confirmPassword } = {}) {
      if (!signedIn) throw new Error(ERRORS.notSignedIn)

      if (!(await currentPasswordIs(String(currentPassword ?? '')))) {
        throw new Error(ERRORS.wrongCurrent)
      }

      const name = String(username ?? '').trim()
      if (name.length < 1 || name.length > MAX_USERNAME_LENGTH) throw new Error(ERRORS.username)

      const saved = readSaved(store)
      const isDefault = !saved
      const newPass = String(newPassword ?? '')
      const confirm = String(confirmPassword ?? '')
      const changingPassword = newPass !== '' || confirm !== ''

      if (isDefault && !changingPassword) throw new Error(ERRORS.needNewPassword)

      if (changingPassword) {
        if (newPass.length < MIN_PASSWORD_LENGTH) throw new Error(ERRORS.tooShort)
        if (newPass === DEFAULT_PASSWORD) throw new Error(ERRORS.isDefault)
        if (await currentPasswordIs(newPass)) throw new Error(ERRORS.sameAsCurrent)
        if (newPass !== confirm) throw new Error(ERRORS.mismatch)
      }

      const currentName = saved ? saved.username : DEFAULT_USERNAME
      if (!changingPassword && name === currentName) throw new Error(ERRORS.nothingToChange)

      const { salt, hash } = changingPassword
        ? await hashPassword(newPass)
        : { salt: saved.salt, hash: saved.password_hash }

      store.save({ username: name, password_hash: hash, salt })
      signedIn = true
      return { username: name }
    },

    // "Forgot password?": back to the defaults. Only the sign-in row is removed.
    resetCredentials() {
      store.clear()
      signedIn = false
    }
  }
}
