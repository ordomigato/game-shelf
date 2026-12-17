import AxeBuilder from '@axe-core/playwright'
import type { Page } from '@playwright/test'
import { expect, test } from './fixtures'
import { fakeList } from './support/lists'
import { signInAs } from './support/session'

/**
 * Runs axe on each main page against WCAG 2.0 and 2.1, levels A and AA.
 * A page is checked once what a person would see has loaded, in the light
 * and dark themes, since each has its own colours.
 */
const WCAG = ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa']

const themes = ['light', 'dark'] as const

async function useTheme(page: Page, theme: (typeof themes)[number]) {
  await page.addInitScript((value) => {
    localStorage.setItem('nuxt-color-mode', value)
  }, theme)
}

async function expectNoViolations(page: Page) {
  const { violations } = await new AxeBuilder({ page }).withTags(WCAG).analyze()
  // Rule, element and axe's summary, so a failure says what to fix.
  const found = violations.flatMap((violation) =>
    violation.nodes.map(
      (node) =>
        `${violation.id}: ${node.html}\n  ${node.failureSummary?.replaceAll('\n', '\n  ')}`,
    ),
  )
  expect(found, 'WCAG violations').toEqual([])
}

const collection = {
  id: '10000000-0000-4000-8000-000000000001',
  title: 'Zelda Games',
  slug: 'zelda-games',
  description: 'Every Zelda I own.',
  visibility: 'public',
  color: '#22c55e',
  itemCount: 1,
  updatedAt: '2026-01-01T00:00:00.000Z',
}
const game = {
  id: '30000000-0000-4000-8000-000000000001',
  igdbId: 1026,
  name: 'A Link to the Past',
  coverId: null,
  releaseDate: '1991-11-21',
  releasePrecision: 'day',
  genres: ['Adventure'],
  data: {},
  owned: true,
  wishlisted: false,
  ownedOn: [],
  wantedOn: [],
  addedAt: '2026-05-02T10:00:00.000Z',
  inCollections: [collection],
  platforms: ['SNES'],
}

/** Stubs what a signed-in retro_fan's pages and sidebar ask for. */
async function signInWithShelf(page: Page) {
  await signInAs(page, { username: 'retro_fan' })
  await page.route('**/api/collections', (route) =>
    route.fulfill({ json: [collection] }),
  )
  await page.route('**/api/u/retro_fan/collections', (route) =>
    route.fulfill({ json: [collection] }),
  )
  await page.route('**/api/u/retro_fan/collections/zelda-games', (route) =>
    route.fulfill({
      json: { ...collection, isOwner: true, fields: [], items: [game] },
    }),
  )
  await page.route('**/api/lists', (route) =>
    route.fulfill({ json: { owned: 1, wishlist: 0 } }),
  )
  await page.route('**/api/blocks', (route) =>
    route.fulfill({
      json: [
        { username: 'sam_k', displayName: null, since: '2026-01-01T00:00:00Z' },
      ],
    }),
  )
  await fakeList(page, 'retro_fan', 'owned', [game])
}

interface Checked {
  name: string
  path: string
  heading: string
  /** Text that shows once the page's data has loaded. */
  shows?: string
}

const publicPages: Checked[] = [
  { name: 'home', path: '/', heading: 'Find any game' },
  { name: 'about', path: '/about', heading: 'About' },
  { name: 'pricing', path: '/pricing', heading: 'Pricing' },
  { name: 'contact', path: '/contact', heading: 'Contact' },
  { name: 'privacy', path: '/privacy', heading: 'Privacy' },
  { name: 'sign in', path: '/login', heading: 'Sign in' },
  { name: 'sign up', path: '/signup', heading: 'Create an account' },
  { name: 'explore', path: '/explore', heading: 'Explore' },
  {
    name: 'game details',
    path: '/games/1026',
    heading: 'The Legend of Zelda: A Link to the Past',
  },
]

const signedInPages: Checked[] = [
  { name: 'home', path: '/', heading: 'Find any game' },
  {
    name: 'my collections',
    path: '/u/retro_fan/shelf',
    heading: 'My collections',
    shows: 'Zelda Games',
  },
  {
    name: 'a collection',
    path: '/u/retro_fan/shelf/zelda-games',
    heading: 'Zelda Games',
    shows: 'A Link to the Past',
  },
  {
    name: 'owned',
    path: '/u/retro_fan/shelf/owned',
    heading: 'Owned',
    shows: 'A Link to the Past',
  },
  {
    name: 'settings',
    path: '/account/settings',
    heading: 'Account',
    shows: 'sam_k',
  },
  { name: 'fields', path: '/account/fields', heading: 'Account' },
]

for (const theme of themes) {
  test.describe(`${theme} theme`, () => {
    test.beforeEach(async ({ page }) => {
      await useTheme(page, theme)
      await page.route('https://images.igdb.com/**', (route) =>
        route.fulfill({ status: 404 }),
      )
    })

    async function check(page: Page, { path, heading, shows }: Checked) {
      await page.goto(path)
      await expect(page.locator('html')).toHaveClass(
        new RegExp(`\\b${theme}\\b`),
      )
      await expect(
        page.getByRole('heading', { level: 1, name: heading }),
      ).toBeVisible()
      if (shows) await expect(page.getByText(shows).first()).toBeVisible()
      await expectNoViolations(page)
    }

    for (const checked of publicPages) {
      test(`${checked.name} meets WCAG 2.1 AA`, async ({ page }) => {
        await check(page, checked)
      })
    }

    test.describe('signed in', () => {
      test.beforeEach(async ({ page }) => {
        await signInWithShelf(page)
      })

      for (const checked of signedInPages) {
        test(`${checked.name} meets WCAG 2.1 AA`, async ({ page }) => {
          await check(page, checked)
        })
      }
    })
  })
}
