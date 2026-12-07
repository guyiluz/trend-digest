import { ValidationError, tokenSetupUrl } from './repostack.js'

const describe = (error) =>
  error instanceof ValidationError ? error.issues.map((issue) => issue.message).join(', ') : error.message

export function start(page, client) {
  const signIn = page.querySelector('#sign-in')
  const notes = page.querySelector('#notes')
  const addNote = page.querySelector('#add-note')
  const list = page.querySelector('#note-list')
  const status = page.querySelector('#status')
  let db = null

  if (client.github !== null) {
    page.querySelector('#create-token').href = tokenSetupUrl(client.github)
    page.querySelector('#create-classic-token').href =
      `https://github.com/settings/tokens/new?scopes=repo&description=${encodeURIComponent(client.github.repo)}`
  }

  const show = (message) => {
    status.textContent = message
  }

  const render = async () => {
    try {
      const rows = await db.notes.list()
      list.replaceChildren(
        ...rows.map((row) => {
          const item = page.createElement('li')
          item.textContent = `${row.text} (${row.createdBy})`
          return item
        }),
      )
    } catch (error) {
      show(describe(error))
    }
  }

  const signedIn = (session) => {
    signIn.hidden = true
    notes.hidden = false
    page.querySelector('#user').textContent = session.identity.login
    db = client.db()
    db.subscribe(render)
    render()
  }

  const signedOut = () => {
    db = null
    notes.hidden = true
    signIn.hidden = false
  }

  client.auth.subscribe((session) => (session ? signedIn(session) : signedOut()))

  signIn.addEventListener('submit', async (event) => {
    event.preventDefault()
    show('Signing in…')
    try {
      await client.auth.signIn(signIn.elements.token.value)
      show('')
    } catch (error) {
      show(describe(error))
    }
  })

  addNote.addEventListener('submit', async (event) => {
    event.preventDefault()
    show('Saving…')
    try {
      await db.notes.create({ text: addNote.elements.text.value })
      addNote.reset()
      show('')
    } catch (error) {
      show(describe(error))
    }
  })

  page.querySelector('#sign-out').addEventListener('click', () => client.auth.signOut())

  client.auth.restore().then(
    (identity) => identity ?? signedOut(),
    (error) => {
      show(describe(error))
      signedOut()
    },
  )
}
