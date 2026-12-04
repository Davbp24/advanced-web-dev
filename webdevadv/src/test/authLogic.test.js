import { describe, expect, test } from 'vitest'
import {
  createAuth,
  hashPassword,
  verifyPassword,
  DEFAULT_USERNAME,
  DEFAULT_PASSWORD,
  ERRORS
} from '../../auth/authLogic.js'

// Stands in for the one-row managerCredentialTable, so these tests run without SQLite.
function fakeStore(initial = null) {
  let row = initial
  const store = {
    saves: 0,
    get: () => row,
    save: (r) => {
      store.saves += 1
      row = { ...r }
    },
    clear: () => {
      row = null
    },
    peek: () => row
  }
  return store
}

async function signedInAuth(store = fakeStore()) {
  const auth = createAuth({ store })
  await auth.signIn(DEFAULT_USERNAME, DEFAULT_PASSWORD)
  return auth
}

// A store that already has a custom sign-in: danny / theater2026
async function customStore() {
  const { salt, hash } = await hashPassword('theater2026')
  return fakeStore({ username: 'danny', password_hash: hash, salt })
}

const form = (overrides) => ({
  username: 'admin',
  currentPassword: DEFAULT_PASSWORD,
  newPassword: 'theater2026',
  confirmPassword: 'theater2026',
  ...overrides
})

describe('password hashing', () => {
  test('the hash does not contain the password', async () => {
    const { hash } = await hashPassword('theater2026')
    expect(hash).not.toContain('theater2026')
    expect(hash).toHaveLength(128)
  })

  test('the same password gets a different hash with a new salt', async () => {
    const a = await hashPassword('theater2026')
    const b = await hashPassword('theater2026')
    expect(a.salt).not.toBe(b.salt)
    expect(a.hash).not.toBe(b.hash)
  })

  test('verifyPassword accepts the right password and rejects a wrong one', async () => {
    const { salt, hash } = await hashPassword('theater2026')
    expect(await verifyPassword('theater2026', salt, hash)).toBe(true)
    expect(await verifyPassword('theater2027', salt, hash)).toBe(false)
  })
})

describe('status', () => {
  test('an empty store means the default sign-in, and the defaults are included', () => {
    const status = createAuth({ store: fakeStore() }).status()
    expect(status).toEqual({
      signedIn: false,
      isDefault: true,
      username: 'admin',
      defaultUsername: 'admin',
      defaultPassword: '123'
    })
  })

  test('an unreadable row counts as default so nobody is locked out', () => {
    const bad = fakeStore({ username: 'danny', password_hash: 'not hex!', salt: 'zz' })
    expect(createAuth({ store: bad }).status().isDefault).toBe(true)
  })

  test('a store that throws counts as default', () => {
    const broken = {
      get: () => {
        throw new Error('disk')
      },
      save() {},
      clear() {}
    }
    expect(createAuth({ store: broken }).status().isDefault).toBe(true)
  })

  test('a custom sign-in hides the defaults', async () => {
    const status = createAuth({ store: await customStore() }).status()
    expect(status.isDefault).toBe(false)
    expect(status.username).toBe('danny')
    expect(status).not.toHaveProperty('defaultPassword')
    expect(status).not.toHaveProperty('defaultUsername')
  })
})

describe('sign in and out (US1)', () => {
  test('admin / 123 works while the store is empty', async () => {
    const auth = createAuth({ store: fakeStore() })
    await auth.signIn('admin', '123')
    expect(auth.status().signedIn).toBe(true)
  })

  test('the old hardcoded logins no longer work', async () => {
    const auth = createAuth({ store: fakeStore() })
    await expect(auth.signIn('1', '2')).rejects.toThrow(ERRORS.badSignIn)
    await expect(auth.signIn('david', '456')).rejects.toThrow(ERRORS.badSignIn)
  })

  test('a wrong username and a wrong password give the same message', async () => {
    const auth = createAuth({ store: fakeStore() })
    await expect(auth.signIn('admin', 'wrong')).rejects.toThrow(ERRORS.badSignIn)
    await expect(auth.signIn('nobody', '123')).rejects.toThrow(ERRORS.badSignIn)
    expect(auth.status().signedIn).toBe(false)
  })

  test('missing fields are a failed sign-in, not a crash', async () => {
    const auth = createAuth({ store: fakeStore() })
    await expect(auth.signIn(undefined, undefined)).rejects.toThrow(ERRORS.badSignIn)
  })

  test('sign out', async () => {
    const auth = await signedInAuth()
    auth.signOut()
    expect(auth.status().signedIn).toBe(false)
  })

  test('a custom sign-in works and the defaults stop working', async () => {
    const auth = createAuth({ store: await customStore() })
    await expect(auth.signIn('admin', '123')).rejects.toThrow(ERRORS.badSignIn)
    await auth.signIn('danny', 'theater2026')
    expect(auth.status().signedIn).toBe(true)
  })

  test('the username must match exactly', async () => {
    const auth = createAuth({ store: await customStore() })
    await expect(auth.signIn('Danny', 'theater2026')).rejects.toThrow(ERRORS.badSignIn)
  })
})

describe('change username and password (US3)', () => {
  test('refused when not signed in', async () => {
    const auth = createAuth({ store: fakeStore() })
    await expect(auth.changeCredentials(form())).rejects.toThrow(ERRORS.notSignedIn)
  })

  test('refused with the wrong current password', async () => {
    const auth = await signedInAuth()
    await expect(auth.changeCredentials(form({ currentPassword: 'nope' }))).rejects.toThrow(
      ERRORS.wrongCurrent
    )
  })

  test.each([[''], ['   '], ['x'.repeat(33)]])('refused for username %j', async (username) => {
    const auth = await signedInAuth()
    await expect(auth.changeCredentials(form({ username }))).rejects.toThrow(ERRORS.username)
  })

  test('while default, a new password is required', async () => {
    const auth = await signedInAuth()
    await expect(
      auth.changeCredentials(form({ username: 'danny', newPassword: '', confirmPassword: '' }))
    ).rejects.toThrow(ERRORS.needNewPassword)
  })

  test('refused when the new password is under 8 characters', async () => {
    const auth = await signedInAuth()
    await expect(
      auth.changeCredentials(form({ newPassword: 'short', confirmPassword: 'short' }))
    ).rejects.toThrow(ERRORS.tooShort)
  })

  test('the default password can never be chosen again', async () => {
    // The default '123' is under 8 characters, so the length rule refuses it first.
    // (The separate "can't be the default" rule is a backstop in case the default
    // is ever changed to something 8+ characters long.)
    const auth = await signedInAuth()
    await expect(
      auth.changeCredentials(form({ newPassword: '123', confirmPassword: '123' }))
    ).rejects.toThrow(ERRORS.tooShort)
  })

  test('refused when the new password equals the current one', async () => {
    const auth = createAuth({ store: await customStore() })
    await auth.signIn('danny', 'theater2026')
    await expect(
      auth.changeCredentials({
        username: 'danny',
        currentPassword: 'theater2026',
        newPassword: 'theater2026',
        confirmPassword: 'theater2026'
      })
    ).rejects.toThrow(ERRORS.sameAsCurrent)
  })

  test('refused when the two new passwords differ', async () => {
    const auth = await signedInAuth()
    await expect(auth.changeCredentials(form({ confirmPassword: 'theater2027' }))).rejects.toThrow(
      ERRORS.mismatch
    )
  })

  test('a failed change saves nothing', async () => {
    const store = fakeStore()
    const auth = await signedInAuth(store)
    await expect(auth.changeCredentials(form({ confirmPassword: 'x' }))).rejects.toThrow()
    expect(store.saves).toBe(0)
    expect(store.peek()).toBeNull()
  })

  test('default -> new username and password: one row saved, hash only', async () => {
    const store = fakeStore()
    const auth = await signedInAuth(store)
    const result = await auth.changeCredentials(form({ username: '  danny  ' }))

    expect(result).toEqual({ username: 'danny' })
    expect(store.saves).toBe(1)
    const row = store.peek()
    expect(row.username).toBe('danny')
    expect(row.password_hash).not.toContain('theater2026')
    expect(JSON.stringify(row)).not.toContain('theater2026')

    const status = auth.status()
    expect(status.isDefault).toBe(false)
    expect(status.signedIn).toBe(true)
    expect(status).not.toHaveProperty('defaultPassword')

    // A fresh start (app reopened) with the same saved row
    const reopened = createAuth({ store })
    await expect(reopened.signIn('admin', '123')).rejects.toThrow(ERRORS.badSignIn)
    await reopened.signIn('danny', 'theater2026')
  })

  test('nothing changed is refused', async () => {
    const auth = createAuth({ store: await customStore() })
    await auth.signIn('danny', 'theater2026')
    await expect(
      auth.changeCredentials({
        username: 'danny',
        currentPassword: 'theater2026',
        newPassword: '',
        confirmPassword: ''
      })
    ).rejects.toThrow(ERRORS.nothingToChange)
  })
})

describe('change again later (US4)', () => {
  test('username only: keeps the password', async () => {
    const store = await customStore()
    const oldHash = store.peek().password_hash
    const auth = createAuth({ store })
    await auth.signIn('danny', 'theater2026')

    await auth.changeCredentials({
      username: 'dan',
      currentPassword: 'theater2026',
      newPassword: '',
      confirmPassword: ''
    })

    expect(store.peek().username).toBe('dan')
    expect(store.peek().password_hash).toBe(oldHash)
    const reopened = createAuth({ store })
    await reopened.signIn('dan', 'theater2026')
  })

  test('changing the password again replaces the hash', async () => {
    const store = await customStore()
    const oldHash = store.peek().password_hash
    const auth = createAuth({ store })
    await auth.signIn('danny', 'theater2026')

    await auth.changeCredentials({
      username: 'danny',
      currentPassword: 'theater2026',
      newPassword: 'popcorn-time',
      confirmPassword: 'popcorn-time'
    })

    expect(store.peek().password_hash).not.toBe(oldHash)
    const reopened = createAuth({ store })
    await expect(reopened.signIn('danny', 'theater2026')).rejects.toThrow(ERRORS.badSignIn)
    await reopened.signIn('danny', 'popcorn-time')
  })
})

describe('forgot password (US5)', () => {
  test('reset goes back to admin / 123 and signs out', async () => {
    const store = await customStore()
    const auth = createAuth({ store })
    await auth.signIn('danny', 'theater2026')

    auth.resetCredentials()

    expect(store.peek()).toBeNull()
    const status = auth.status()
    expect(status.signedIn).toBe(false)
    expect(status.isDefault).toBe(true)
    expect(status.defaultPassword).toBe('123')
    await auth.signIn('admin', '123')
  })
})
